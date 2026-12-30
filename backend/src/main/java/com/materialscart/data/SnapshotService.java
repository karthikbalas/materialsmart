package com.materialscart.data;

import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.common.Db;
import com.materialscart.security.Caller;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/** Builds the caller-scoped snapshot. */
@Service
public class SnapshotService {
    public static final String LIVE_OFFER = "t.active AND EXISTS (SELECT 1 FROM suppliers s WHERE s.id = t.supplier_id AND s.status = 'verified')"
            + " AND EXISTS (SELECT 1 FROM products p WHERE p.id = t.product_id AND p.active)";
    public static final String LIVE_PRODUCT = "t.active AND EXISTS (SELECT 1 FROM categories c WHERE c.id = t.category_id AND c.active)";

    private final Views v;
    private final Db db;

    public SnapshotService(Views v, Db db) { this.v = v; this.db = db; }

    private List<ObjectNode> all(String c) { return v.list(c, "TRUE"); }

    @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
    public Map<String, List<ObjectNode>> snapshot(Caller c) {
        Map<String, List<ObjectNode>> s = new LinkedHashMap<>();
        for (String k : Views.ALL.keySet()) s.put(k, List.of());
        s.put("brands", all("brands"));
        s.put("units", all("units"));
        s.put("reviews", all("reviews"));

        if (c.staff()) {
            s.put("suppliers", all("suppliers"));
            s.put("categories", all("categories"));
            s.put("products", all("products"));
            s.put("offers", all("offers"));
            s.put("coupons", all("coupons"));
            s.put("users", c.can("users:read") ? all("users") : v.list("users", "t.id = ?", c.id()));
            if (c.can("orders:read")) {
                s.put("orders", all("orders"));
                s.put("deliveries", all("deliveries"));
                s.put("payments", all("payments"));
            }
            if (c.can("quotations")) s.put("quotations", all("quotations"));
            if (c.can("support")) s.put("tickets", all("tickets"));
            if (c.can("commissions")) s.put("payouts", all("payouts"));
            s.put("addresses", c.admin() ? all("addresses") : v.list("addresses", "t.user_id = ?", c.id()));
            s.put("projects", c.admin() ? all("projects") : v.list("projects", "t.user_id = ?", c.id()));
            s.put("conversations", v.list("conversations", "t.user_id = ?", c.id()));
            return s;
        }

        String sid = c.supplier() ? c.supplierId() : "";
        String uid = c.guest() ? "" : c.id();
        // Buyers receive the seller's GSTIN and address, which their invoices must show.
        String bought = "EXISTS (SELECT 1 FROM orders o WHERE o.supplier_id = t.id AND o.user_id = ?)";
        s.put("suppliers", v.listAs("suppliers", "CASE WHEN t.id = ? THEN " + Views.view("suppliers").json()
                        + " WHEN " + bought + " THEN " + Views.SUPPLIER_PUBLIC + " || jsonb_build_object('gstin', t.gstin, 'address', t.address)"
                        + " ELSE " + Views.SUPPLIER_PUBLIC + " END",
                "t.status = 'verified' OR t.id = ? OR " + bought, sid, uid, sid, uid));
        s.put("categories", v.list("categories", "t.active"));
        s.put("products", v.list("products", "(" + LIVE_PRODUCT + ") OR t.created_by = ? OR EXISTS (SELECT 1 FROM supplier_prices o WHERE o.product_id = t.id AND o.supplier_id = ?)", uid, sid));
        s.put("offers", v.list("offers", "(" + LIVE_OFFER + ") OR t.supplier_id = ?", sid));
        s.put("coupons", v.list("coupons", "t.active"));
        if (c.guest()) return s;

        s.put("users", v.list("users", "t.id = ?", uid));
        for (String k : List.of("addresses", "projects", "tickets", "conversations")) s.put(k, v.list(k, "t.user_id = ?", uid));
        s.put("orders", v.list("orders", "t.user_id = ? OR t.supplier_id = ?", uid, sid));
        s.put("deliveries", v.list("deliveries", "t.supplier_id = ? OR EXISTS (SELECT 1 FROM orders o WHERE o.id = t.order_id AND o.user_id = ?)", sid, uid));
        if (c.supplier()) {
            s.put("payments", supplierPayments(sid));
            s.put("quotations", v.list("quotations", "t.user_id = ? OR jsonb_exists(t.supplier_ids, ?)", uid, sid).stream()
                    .map(q -> forSupplier(q, c)).toList());
            s.put("payouts", v.list("payouts", "t.supplier_id = ?", sid));
        } else {
            s.put("payments", v.list("payments", "t.user_id = ?", uid));
            s.put("quotations", v.list("quotations", "t.user_id = ?", uid));
        }
        return s;
    }

    /** Suppliers see payment state only for their own share of a checkout. */
    private List<ObjectNode> supplierPayments(String sid) {
        List<ObjectNode> list = v.list("payments", "EXISTS (SELECT 1 FROM orders o WHERE o.payment_id = t.id AND o.supplier_id = ?)", sid);
        var mine = new java.util.HashSet<>(db.strs("SELECT id FROM orders WHERE supplier_id = ?", sid));
        Map<String, java.math.BigDecimal> share = new java.util.HashMap<>();
        for (var r : db.rows("SELECT payment_id, sum(total) AS amt FROM orders WHERE supplier_id = ? GROUP BY payment_id", sid))
            share.put((String) r.get("payment_id"), (java.math.BigDecimal) r.get("amt"));
        for (ObjectNode p : list) {
            p.put("amount", share.get(p.path("id").asText()));
            p.put("reference", "");
            ArrayNode kept = p.arrayNode();
            p.path("refunds").forEach(r -> { if (mine.contains(r.path("orderId").asText())) kept.add(r); });
            p.set("refunds", kept);
        }
        return list;
    }

    /** Hides competing bids and, until accepted, the buyer's contact details. */
    public static ObjectNode forSupplier(ObjectNode q, Caller c) {
        if (c.id().equals(q.path("userId").asText(null))) return q;
        String sid = c.supplierId();
        ArrayNode own = q.arrayNode();
        q.path("responses").forEach(r -> { if (sid.equals(r.path("supplierId").asText())) own.add(r); });
        q.set("responses", own);
        q.putArray("supplierIds").add(sid);
        if (!sid.equals(q.path("acceptedSupplierId").asText(null))) {
            q.put("phone", "");
            q.put("email", "");
        }
        return q;
    }
}
