package com.materialscart.order;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.common.ApiException;
import com.materialscart.common.CatalogCache;
import com.materialscart.common.Db;
import com.materialscart.common.In;
import com.materialscart.data.Views;
import com.materialscart.order.OrderStateMachine.Actor;
import com.materialscart.payment.PaymentGateway;
import com.materialscart.payment.PaymentService;
import com.materialscart.security.Caller;
import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class OrderService {
    private static final ZoneId IST = ZoneId.of("Asia/Kolkata");
    private final Db db;
    private final Views views;
    private final PaymentGateway gateway;
    private final PaymentService payments;
    private final CatalogCache cache;

    public OrderService(Db db, Views views, PaymentGateway gateway, PaymentService payments, CatalogCache cache) {
        this.db = db; this.views = views; this.gateway = gateway; this.payments = payments; this.cache = cache;
    }

    private static double d(Object o) { return ((Number) o).doubleValue(); }
    private static Double dn(Object o) { return o == null ? null : d(o); }
    private static String s(Map<String, Object> m, String k) { return (String) m.get(k); }

    static Map<String, Object> cols(Object... kv) {
        Map<String, Object> m = new LinkedHashMap<>();
        for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
        return m;
    }

    @Transactional
    public Map<String, Object> checkout(Caller c, OrderController.CheckoutRequest in) {
        if (!c.buyer()) throw ApiException.forbidden("Only customer and contractor accounts can place orders.");
        boolean cod = "cod".equals(in.method());
        if (!cod && !gateway.configured())
            throw ApiException.unavailable("PAYMENT_GATEWAY_UNAVAILABLE", "Online payments are not available right now. Please choose cash on delivery.");

        if (!db.exists("SELECT 1 FROM addresses WHERE id = ? AND user_id = ?", in.addressId(), c.id()))
            throw ApiException.badRequest("Select a delivery address.");
        ObjectNode address = views.get("addresses", in.addressId());
        String loc = address.path("locationId").asText();
        double km = d(db.row("SELECT distance_km FROM locations WHERE id = ?", loc).get("distance_km"));

        String scheduled = in.scheduledDate() == null ? "" : in.scheduledDate().trim();
        if (!scheduled.isEmpty()) {
            In.parseDate("scheduledDate", scheduled);
            LocalDate day = LocalDate.parse(scheduled.substring(0, 10));
            LocalDate today = LocalDate.now(IST);
            if (day.isBefore(today.minusDays(1)) || day.isAfter(today.plusDays(365)))
                throw ApiException.invalid("scheduledDate must be within the next year");
        }

        Map<String, BigDecimal> qty = new LinkedHashMap<>();
        for (var it : in.items()) {
            if (qty.put(it.offerId(), it.qty()) != null) throw ApiException.invalid("Duplicate cart line for offer " + it.offerId());
        }
        Object[] ids = qty.keySet().toArray();
        String ph = Db.placeholders(ids.length);

        // Lock inventory in a stable order to avoid deadlocks between concurrent checkouts.
        db.rows("SELECT offer_id FROM inventory WHERE offer_id IN (" + ph + ") ORDER BY offer_id FOR UPDATE", ids);

        Map<String, Map<String, Object>> rows = new HashMap<>();
        for (var r : db.rows("""
                SELECT o.id, o.product_id, o.supplier_id, o.price, o.min_order_qty, o.active, i.stock,
                       p.name, p.active AS p_active, p.gst_rate, p.weight_kg, p.volume_m3, b.name AS brand, u.code AS unit,
                       COALESCE((SELECT url FROM product_images im WHERE im.product_id = p.id ORDER BY position LIMIT 1), '') AS image
                FROM supplier_prices o JOIN inventory i ON i.offer_id = o.id JOIN products p ON p.id = o.product_id
                JOIN brands b ON b.id = p.brand_id JOIN units u ON u.id = p.unit_id
                WHERE o.id IN (""" + ph + ")", ids)) rows.put(s(r, "id"), r);
        if (rows.size() != qty.size()) throw ApiException.conflict("UNAVAILABLE", "Some items are no longer available.");

        Map<String, List<Pricing.Tier>> tiers = new HashMap<>();
        for (var t : db.rows("SELECT offer_id, min_qty, price FROM bulk_price_tiers WHERE offer_id IN (" + ph + ")", ids))
            tiers.computeIfAbsent(s(t, "offer_id"), k -> new ArrayList<>()).add(new Pricing.Tier(d(t.get("min_qty")), d(t.get("price"))));

        List<Pricing.Line> lines = new ArrayList<>();
        Map<String, Pricing.SupplierTerms> suppliers = new LinkedHashMap<>();
        for (var e : qty.entrySet()) {
            var r = rows.get(e.getKey());
            String sid = s(r, "supplier_id");
            if (!suppliers.containsKey(sid)) {
                var sr = db.row("SELECT *, jsonb_exists(service_areas, ?) AS serves FROM suppliers WHERE id = ?", loc, sid);
                if (!"verified".equals(sr.get("status")) || !Boolean.TRUE.equals(sr.get("serves")))
                    throw ApiException.conflict("NOT_SERVICEABLE", sr.get("name") + " does not deliver to this address.");
                suppliers.put(sid, new Pricing.SupplierTerms(sid, s(sr, "name"), d(sr.get("commission_rate")), (Boolean) sr.get("cod_allowed"),
                        new Pricing.DeliveryConfig(d(sr.get("base_charge")), d(sr.get("per_km")), d(sr.get("per_tonne")),
                                d(sr.get("per_cubic_metre")), dn(sr.get("free_above")), (Integer) sr.get("dispatch_days"))));
            }
            BigDecimal q = e.getValue(), stock = (BigDecimal) r.get("stock"), moq = (BigDecimal) r.get("min_order_qty");
            String name = s(r, "name");
            if (!Boolean.TRUE.equals(r.get("p_active"))) throw ApiException.conflict("UNAVAILABLE", name + ": No longer available");
            if (!Boolean.TRUE.equals(r.get("active")) || stock.signum() <= 0) throw ApiException.conflict("OUT_OF_STOCK", name + ": Out of stock");
            if (q.compareTo(stock) > 0) throw ApiException.conflict("OUT_OF_STOCK", name + ": Only " + stock.stripTrailingZeros().toPlainString() + " available");
            if (q.compareTo(moq) < 0) throw ApiException.badRequest(name + ": Minimum order is " + moq.stripTrailingZeros().toPlainString());
            lines.add(new Pricing.Line(e.getKey(), sid, d(r.get("price")), tiers.getOrDefault(e.getKey(), List.of()), q.doubleValue(),
                    d(r.get("gst_rate")), d(r.get("weight_kg")), d(r.get("volume_m3"))));
        }

        String code = in.couponCode() == null ? "" : in.couponCode().trim().toUpperCase(Locale.ROOT);
        Pricing.Coupon coupon = null;
        if (!code.isEmpty()) {
            var cr = db.row("SELECT * FROM coupons WHERE code = ? FOR UPDATE", code);
            if (cr != null) coupon = new Pricing.Coupon(code, s(cr, "type"), d(cr.get("value")), d(cr.get("min_order")), dn(cr.get("max_discount")),
                    In.parseDate("expiresAt", s(cr, "expires_at")), (Boolean) cr.get("active"), (Integer) cr.get("usage_limit"),
                    (Integer) cr.get("used"), s(cr, "supplier_id"));
        }

        Pricing.Cart cart = Pricing.price(lines, suppliers, km, !code.isEmpty(), coupon, "express".equals(in.deliverySpeed()), Instant.now());
        if (cart.total().signum() <= 0) throw ApiException.badRequest("Order total must be greater than zero.");
        if (cod) {
            String b = Pricing.codBlocker(new ArrayList<>(suppliers.values()), cart.total());
            if (b != null) throw new ApiException(400, "COD_UNAVAILABLE", b);
        }

        String checkoutId = "chk_" + Db.id().replace("-", "");
        String paymentId = Db.id();
        String reference = cod ? "COD-" + checkoutId.substring(checkoutId.length() - 8).toUpperCase(Locale.ROOT)
                : gateway.createOrder(cart.total(), checkoutId).id();
        db.insert("payments", cols("id", paymentId, "checkout_id", checkoutId, "user_id", c.id(), "method", in.method(),
                "gateway", cod ? "cod" : gateway.name(), "amount", cart.total(), "reference", reference, "status", "pending"), c.id());

        List<JsonNode> orders = new ArrayList<>();
        for (Pricing.Group g : cart.groups()) {
            String oid = Db.id();
            String date = scheduled.isEmpty() ? LocalDate.now(IST).plusDays(g.delivery().days()).toString() : scheduled;
            String number = "MC" + db.count("SELECT nextval('order_number_seq')");
            db.insert("orders", cols("id", oid, "number", number, "checkout_id", checkoutId, "user_id", c.id(), "customer_name", c.name(),
                    "supplier_id", g.supplier().id(), "subtotal", g.subtotal(), "discount", g.discount(), "tax", g.tax(),
                    "delivery_charge", g.delivery().charge(), "total", g.total(),
                    "commission_rate", BigDecimal.valueOf(g.supplier().commissionRate()), "commission", g.commission(),
                    "coupon_code", g.discount().signum() > 0 ? code : null, "status", "placed", "address", db.json(address),
                    "delivery_speed", in.deliverySpeed(), "scheduled_date", date, "payment_id", paymentId), c.id());
            int pos = 0;
            for (Pricing.PricedLine l : g.lines()) {
                String off = l.line().offerId();
                var r = rows.get(off);
                db.insert("order_items", cols("id", Db.id(), "order_id", oid, "offer_id", off, "product_id", r.get("product_id"),
                        "name", r.get("name"), "brand", r.get("brand"), "image", r.get("image"), "unit", r.get("unit"),
                        "qty", qty.get(off), "unit_price", l.unitPrice(), "gst_rate", r.get("gst_rate"), "total", l.total(), "position", pos++), c.id());
                if (db.update("UPDATE inventory SET stock = stock - ?, updated_by = ? WHERE offer_id = ? AND stock >= ?", qty.get(off), c.id(), off, qty.get(off)) != 1)
                    throw ApiException.conflict("OUT_OF_STOCK", r.get("name") + ": Out of stock");
            }
            event(oid, "placed", null, c.id());
            db.insert("deliveries", cols("id", Db.id(), "order_id", oid, "supplier_id", g.supplier().id(),
                    "vehicle_type", g.delivery().vehicle(), "scheduled_date", date, "status", "scheduled"), c.id());
            orders.add(views.get("orders", oid));
        }
        if (cart.discount().signum() > 0) db.update("UPDATE coupons SET used = used + 1 WHERE code = ?", code);
        db.update("DELETE FROM cart_items WHERE saved = FALSE AND cart_id IN (SELECT id FROM carts WHERE user_id = ?)", c.id());
        db.audit(c.id(), c.role(), "checkout", "payments", paymentId, Map.of("checkoutId", checkoutId, "total", cart.total()));
        cache.invalidate();

        Map<String, Object> out = new LinkedHashMap<>();
        out.put("checkoutId", checkoutId);
        out.put("orders", orders);
        out.put("payment", views.get("payments", paymentId));
        return out;
    }

    private void event(String orderId, String status, String note, String actor) {
        db.update("INSERT INTO order_status_events(id, order_id, status, note, created_by, updated_by) VALUES (?,?,?,?,?,?)",
                Db.id(), orderId, status, note == null || note.isBlank() ? null : note, actor, actor);
    }

    private void setStatus(String orderId, String status, String note, String actor) {
        db.update("UPDATE orders SET status = ?, updated_by = ? WHERE id = ?", status, actor, orderId);
        event(orderId, status, note, actor);
    }

    /** Locks payment then order (fixed order shared with webhook handling). */
    private Map<String, Object> lockOrder(String orderId) {
        String pid = db.str("SELECT payment_id FROM orders WHERE id = ?", orderId);
        if (pid == null) throw ApiException.notFound("Order not found.");
        payments.lock(pid);
        return db.row("SELECT * FROM orders WHERE id = ? FOR UPDATE", orderId);
    }

    private void close(Map<String, Object> o, String status, String note, String actor) {
        String id = s(o, "id");
        setStatus(id, status, note, actor);
        db.rows("SELECT offer_id FROM inventory WHERE offer_id IN (SELECT offer_id FROM order_items WHERE order_id = ?) ORDER BY offer_id FOR UPDATE", id);
        db.update("""
                UPDATE inventory i SET stock = i.stock + x.qty, updated_by = ?
                FROM (SELECT offer_id, sum(qty) AS qty FROM order_items WHERE order_id = ? GROUP BY offer_id) x
                WHERE i.offer_id = x.offer_id""", actor, id);
        if (!"returned".equals(status))
            db.update("UPDATE deliveries SET status = 'cancelled', updated_by = ? WHERE order_id = ?", actor, id);
        payments.onOrderClosed(s(o, "payment_id"), id, (BigDecimal) o.get("total"), actor);
        cache.invalidate();
    }

    private void requirePaidIfOnline(Map<String, Object> o) {
        var p = db.row("SELECT method, status FROM payments WHERE id = ?", o.get("payment_id"));
        if (!"cod".equals(p.get("method")) && !Set.of("paid", "partially_refunded").contains(s(p, "status")))
            throw ApiException.conflict("PAYMENT_PENDING", "This order is awaiting payment confirmation.");
    }

    @Transactional
    public ObjectNode act(Caller c, String orderId, OrderController.ActionRequest a) {
        var peek = db.row("SELECT user_id, supplier_id FROM orders WHERE id = ?", orderId);
        if (peek == null) throw ApiException.notFound("Order not found.");
        Actor actor;
        if (c.can("orders")) actor = Actor.STAFF;
        else if (c.ownsSupplier(s(peek, "supplier_id"))) actor = Actor.SELLER;
        else if (c.id().equals(peek.get("user_id"))) actor = Actor.BUYER;
        else if (c.can("orders:read")) throw ApiException.forbidden("You have read-only access to orders.");
        else throw ApiException.notFound("Order not found.");

        var o = lockOrder(orderId);
        String reason = a.reason() == null ? "" : a.reason().trim();
        Timestamp delivered = db.jdbc().queryForObject(
                "SELECT max(created_at) FROM order_status_events WHERE order_id = ? AND status = 'delivered'", Timestamp.class, orderId);
        var state = new OrderStateMachine.State(s(o, "status"), s(o, "request_status"), delivered == null ? null : delivered.toInstant());
        var t = OrderStateMachine.apply(state, a.type(), a.status(), reason, a.approve(), actor, Instant.now());

        if ("accepted".equals(t.to())) requirePaidIfOnline(o);
        if ("dispatched".equals(t.to())) {
            var del = db.row("SELECT * FROM deliveries WHERE order_id = ? FOR UPDATE", orderId);
            if (del != null) {
                if (s(del, "driver_name").isBlank() || s(del, "vehicle_number").isBlank())
                    throw ApiException.conflict("INVALID_TRANSITION", "Assign a vehicle and driver before dispatching.");
                db.update("UPDATE deliveries SET status = 'in_transit', updated_by = ? WHERE order_id = ?", c.id(), orderId);
            }
        }
        if (t.requestType() != null) {
            if ("resolve_request".equals(a.type()))
                db.update("UPDATE orders SET request_status = ? WHERE id = ?", t.requestStatus(), orderId);
            else
                db.update("UPDATE orders SET request_type = ?, request_reason = ?, request_status = ?, request_at = now() WHERE id = ?",
                        t.requestType(), reason, t.requestStatus(), orderId);
        }
        if (t.restock()) close(o, t.to(), t.note(), c.id());
        else setStatus(orderId, t.to(), t.note(), c.id());
        db.audit(c.id(), c.role(), "order." + a.type(), "orders", orderId, Map.of("from", state.status(), "to", t.to()));
        return views.get("orders", orderId);
    }

    @Transactional
    public ObjectNode updateDelivery(Caller c, String deliveryId, OrderController.DeliveryRequest u) {
        var peek = db.row("SELECT order_id, supplier_id FROM deliveries WHERE id = ?", deliveryId);
        if (peek == null) throw ApiException.notFound("Delivery not found.");
        if (!c.can("deliveries") && !c.ownsSupplier(s(peek, "supplier_id"))) {
            if (c.supplier()) throw ApiException.notFound("Delivery not found.");
            throw ApiException.forbidden("You cannot update deliveries.");
        }
        String orderId = s(peek, "order_id");
        var o = lockOrder(orderId);
        var del = db.row("SELECT * FROM deliveries WHERE id = ? FOR UPDATE", deliveryId);
        String from = s(del, "status"), to = u.status();
        OrderStateMachine.checkDelivery(from, to);
        boolean changing = to != null && !to.equals(from);

        Map<String, Object> m = new LinkedHashMap<>();
        if (u.vehicleType() != null) m.put("vehicle_type", u.vehicleType());
        if (u.vehicleNumber() != null) m.put("vehicle_number", u.vehicleNumber().trim());
        if (u.driverName() != null) m.put("driver_name", u.driverName().trim());
        if (u.driverPhone() != null) m.put("driver_phone", u.driverPhone().trim());
        if (u.scheduledDate() != null && !u.scheduledDate().isBlank()) {
            In.parseDate("scheduledDate", u.scheduledDate());
            m.put("scheduled_date", u.scheduledDate());
            db.update("UPDATE orders SET scheduled_date = ?, updated_by = ? WHERE id = ?", u.scheduledDate(), c.id(), orderId);
        }
        java.util.function.Function<String, String> val = k -> (String) m.getOrDefault(k, del.get(k));
        if (("assigned".equals(to) || "in_transit".equals(to))
                && (val.apply("vehicle_number").isBlank() || val.apply("driver_name").isBlank() || val.apply("driver_phone").isBlank()))
            throw ApiException.invalid("Enter vehicle number, driver name and phone.");

        if (changing) {
            m.put("status", to);
            if ("delivered".equals(to) && (u.proof() == null || u.proof().receivedBy() == null || u.proof().receivedBy().isBlank()))
                throw ApiException.invalid("Proof of delivery is required.");
            if ("cancelled".equals(to) && !c.can("deliveries"))
                throw ApiException.forbidden("Only operations staff can cancel a delivery.");
            for (String step : OrderStateMachine.orderStepsForDelivery(s(o, "status"), to)) {
                switch (step) {
                    case "cancelled" -> close(o, "cancelled", "Delivery cancelled", c.id());
                    case "dispatched" -> setStatus(orderId, step, val.apply("vehicle_type") + " " + val.apply("vehicle_number"), c.id());
                    case "delivered" -> { setStatus(orderId, step, null, c.id()); payments.settleCodIfDone(s(o, "payment_id"), c.id()); }
                    default -> setStatus(orderId, step, null, c.id());
                }
            }
            if ("failed".equals(to)) event(orderId, "delivery_failed", "Delivery attempt failed", c.id());
            if ("delivered".equals(to)) {
                m.put("proof_received_by", u.proof().receivedBy().trim());
                m.put("proof_note", u.proof().note() == null ? "" : u.proof().note().trim());
                String photo = u.proof().photo() == null ? "" : In.checkUrl("proof.photo", u.proof().photo().trim());
                m.put("proof_photo", photo.isEmpty() ? null : photo);
                m.put("proof_at", Timestamp.from(Instant.now()));
            }
        }
        db.updateById("deliveries", deliveryId, m, c.id());
        db.audit(c.id(), c.role(), "delivery.update", "deliveries", deliveryId, Map.of("from", from, "to", to == null ? from : to));
        return views.get("deliveries", deliveryId);
    }

    /** Releases stock held by online checkouts that were never paid. */
    @Transactional
    public void expireUnpaid(int minutes) {
        for (String pid : db.strs("SELECT id FROM payments WHERE method <> 'cod' AND status IN ('pending','failed') AND created_at < now() - make_interval(mins => ?) LIMIT 100", minutes)) {
            var p = payments.lock(pid);
            if (!Set.of("pending", "failed").contains(s(p, "status"))) continue;
            for (var o : db.rows("SELECT * FROM orders WHERE payment_id = ? AND status = 'placed' FOR UPDATE", pid))
                close(o, "cancelled", "Payment was not completed in time", "system");
        }
    }
}
