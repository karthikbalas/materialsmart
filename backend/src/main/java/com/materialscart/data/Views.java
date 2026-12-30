package com.materialscart.data;

import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.common.ApiException;
import com.materialscart.common.Db;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/** SQL projections from tables to the camelCase JSON shapes in shared/types.ts. Every projection aliases its root table as "t". */
@Component
public class Views {

    public record View(String table, String from, String json, String order) {}

    private static final String BASE = "'id', t.id, 'createdAt', iso(t.created_at), 'updatedAt', iso(t.updated_at), ";
    private static final String NEWEST = "t.created_at DESC, t.id";
    private static final String OLDEST = "t.created_at, t.id";

    private static String opt(String key, String expr) {
        return " || CASE WHEN " + expr + " IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('" + key + "', " + expr + ") END";
    }

    private static String arr(String inner) { return "COALESCE((" + inner + "), '[]'::jsonb)"; }

    public static final Map<String, View> ALL = new LinkedHashMap<>();

    private static void def(String name, String table, String json, String order) {
        ALL.put(name, new View(table, table + " t", json, order));
    }

    public static final String SUPPLIER_PUBLIC = "(jsonb_build_object(" + BASE
            + "'name', t.name, 'owned', t.owned, 'contactName', '', 'email', '', 'phone', '', 'gstin', '', 'pan', '',"
            + "'address', '', 'city', t.city, 'status', t.status, 'verificationNote', '', 'documents', '[]'::jsonb,"
            + "'commissionRate', 0, 'rating', t.rating, 'serviceAreas', t.service_areas, 'codAllowed', t.cod_allowed,"
            + delivery() + "))";

    private static String delivery() {
        return "'delivery', jsonb_build_object('baseCharge', t.base_charge, 'perKm', t.per_km, 'perTonne', t.per_tonne,"
                + "'perCubicMetre', t.per_cubic_metre, 'freeAbove', t.free_above, 'dispatchDays', t.dispatch_days)";
    }

    static {
        def("users", "users", "(jsonb_build_object(" + BASE + "'name', t.name, 'email', t.email, 'phone', t.phone,"
                + "'role', (SELECT r.role_id FROM user_roles r WHERE r.user_id = t.id LIMIT 1), 'status', t.status,"
                + "'wishlist', " + arr("SELECT jsonb_agg(w.product_id ORDER BY w.created_at, w.product_id) FROM wishlists w WHERE w.user_id = t.id")
                + ")" + opt("supplierId", "t.supplier_id") + opt("company", "t.company") + opt("gstin", "t.gstin") + ")", OLDEST);

        def("suppliers", "suppliers", "jsonb_build_object(" + BASE + "'name', t.name, 'owned', t.owned, 'contactName', t.contact_name,"
                + "'email', t.email, 'phone', t.phone, 'gstin', t.gstin, 'pan', t.pan, 'address', t.address, 'city', t.city,"
                + "'status', t.status, 'verificationNote', t.verification_note, 'documents', t.documents,"
                + "'commissionRate', t.commission_rate, 'rating', t.rating, 'serviceAreas', t.service_areas, 'codAllowed', t.cod_allowed,"
                + delivery() + ")", OLDEST);

        def("categories", "categories", "jsonb_build_object(" + BASE + "'slug', t.slug, 'name', t.name, 'parentId', t.parent_id,"
                + "'image', t.image, 'description', t.description, 'group', t.nav_group, 'order', t.sort_order, 'active', t.active)",
                "t.parent_id NULLS FIRST, t.sort_order, t.id");

        def("brands", "brands", "jsonb_build_object(" + BASE + "'name', t.name, 'tier', t.tier)", "t.name");

        def("units", "units", "jsonb_build_object(" + BASE + "'code', t.code, 'label', t.label, 'short', t.short_label, 'step', t.step)", OLDEST);

        // jsonb does not preserve key order, so specs are spliced in as ordered json text.
        def("products", "products", "('{\"specs\":' || COALESCE((SELECT json_object_agg(s.spec_key, s.spec_value ORDER BY s.position)::text FROM product_specifications s WHERE s.product_id = t.id), '{}') || ',' || substr((jsonb_build_object(" + BASE + "'slug', t.slug, 'name', t.name,"
                + "'brand', (SELECT b.name FROM brands b WHERE b.id = t.brand_id), 'categoryId', t.category_id,"
                + "'subcategoryId', COALESCE(t.subcategory_id, ''), 'grade', t.grade, 'description', t.description,"
                + "'certifications', t.certifications,"
                + "'images', " + arr("SELECT jsonb_agg(i.url ORDER BY i.position) FROM product_images i WHERE i.product_id = t.id") + ","
                + "'unit', (SELECT u.code FROM units u WHERE u.id = t.unit_id), 'weightKg', t.weight_kg, 'volumeM3', t.volume_m3,"
                + "'gstRate', t.gst_rate, 'rating', t.rating, 'reviewCount', t.review_count, 'trending', t.trending,"
                + "'active', t.active, 'keywords', t.keywords)" + opt("tag", "t.tag") + opt("materialKey", "t.material_key") + ")::text, 2))", OLDEST);

        def("offers", "supplier_prices", "jsonb_build_object('id', t.id, 'createdAt', iso(t.created_at),"
                + "'updatedAt', iso(GREATEST(t.updated_at, (SELECT i.updated_at FROM inventory i WHERE i.offer_id = t.id))),"
                + "'productId', t.product_id, 'supplierId', t.supplier_id, 'price', t.price,"
                + "'stock', COALESCE((SELECT i.stock FROM inventory i WHERE i.offer_id = t.id), 0), 'minOrderQty', t.min_order_qty,"
                + "'lowStockThreshold', COALESCE((SELECT i.low_stock_threshold FROM inventory i WHERE i.offer_id = t.id), 0),"
                + "'bulkTiers', " + arr("SELECT jsonb_agg(jsonb_build_object('minQty', b.min_qty, 'price', b.price) ORDER BY b.min_qty) FROM bulk_price_tiers b WHERE b.offer_id = t.id")
                + ", 'active', t.active)", OLDEST);

        def("addresses", "addresses", "jsonb_build_object(" + BASE + "'userId', t.user_id, 'label', t.label, 'name', t.name,"
                + "'phone', t.phone, 'line1', t.line1, 'locationId', t.location_id, 'city', t.city, 'state', t.state,"
                + "'pincode', t.pincode, 'isDefault', t.is_default)", OLDEST);

        def("coupons", "coupons", "jsonb_build_object(" + BASE + "'code', t.code, 'description', t.description, 'type', t.type,"
                + "'value', t.value, 'minOrder', t.min_order, 'maxDiscount', t.max_discount, 'expiresAt', t.expires_at,"
                + "'active', t.active, 'usageLimit', t.usage_limit, 'used', t.used, 'supplierId', t.supplier_id)", OLDEST);

        def("orders", "orders", "(jsonb_build_object(" + BASE + "'number', t.number, 'checkoutId', t.checkout_id, 'userId', t.user_id,"
                + "'customerName', t.customer_name, 'supplierId', t.supplier_id,"
                + "'items', " + arr("SELECT jsonb_agg(jsonb_build_object('offerId', COALESCE(i.offer_id,''), 'productId', COALESCE(i.product_id,''),"
                + "'name', i.name, 'brand', i.brand, 'image', i.image, 'unit', i.unit, 'qty', i.qty, 'unitPrice', i.unit_price,"
                + "'gstRate', i.gst_rate, 'total', i.total) ORDER BY i.position) FROM order_items i WHERE i.order_id = t.id") + ","
                + "'subtotal', t.subtotal, 'discount', t.discount, 'tax', t.tax, 'deliveryCharge', t.delivery_charge, 'total', t.total,"
                + "'commissionRate', t.commission_rate, 'commission', t.commission, 'couponCode', t.coupon_code, 'status', t.status,"
                + "'timeline', " + arr("SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('status', e.status, 'at', iso(e.created_at), 'note', e.note)) ORDER BY e.seq) FROM order_status_events e WHERE e.order_id = t.id") + ","
                + "'address', t.address, 'deliverySpeed', t.delivery_speed, 'scheduledDate', t.scheduled_date, 'paymentId', t.payment_id)"
                + " || CASE WHEN t.request_type IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('request', jsonb_build_object("
                + "'type', t.request_type, 'reason', t.request_reason, 'status', t.request_status, 'at', iso(t.request_at))) END)", NEWEST);

        def("payments", "payments", "jsonb_build_object(" + BASE + "'checkoutId', t.checkout_id, 'userId', t.user_id, 'method', t.method,"
                + "'gateway', t.gateway, 'amount', t.amount, 'reference', t.reference, 'status', t.status,"
                + "'refunds', " + arr("SELECT jsonb_agg(jsonb_build_object('id', r.id, 'orderId', r.order_id, 'amount', r.amount, 'status', r.status, 'at', iso(r.created_at)) ORDER BY r.created_at) FROM refunds r WHERE r.payment_id = t.id")
                + ", 'reconciled', t.reconciled, 'demo', t.demo)", NEWEST);

        def("deliveries", "deliveries", "(jsonb_build_object(" + BASE + "'orderId', t.order_id, 'supplierId', t.supplier_id,"
                + "'vehicleType', t.vehicle_type, 'vehicleNumber', t.vehicle_number, 'driverName', t.driver_name,"
                + "'driverPhone', t.driver_phone, 'scheduledDate', t.scheduled_date, 'status', t.status)"
                + " || CASE WHEN t.proof_at IS NULL THEN '{}'::jsonb ELSE jsonb_build_object('proof', jsonb_strip_nulls(jsonb_build_object("
                + "'receivedBy', t.proof_received_by, 'note', COALESCE(t.proof_note,''), 'photo', t.proof_photo, 'at', iso(t.proof_at)))) END)", NEWEST);

        def("quotations", "quotations", "(jsonb_build_object(" + BASE + "'number', t.number, 'userId', t.user_id, 'name', t.name,"
                + "'phone', t.phone, 'email', t.email, 'locationId', t.location_id,"
                + "'items', " + arr("SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('productId', i.product_id, 'name', i.name, 'qty', i.qty, 'unit', i.unit)) ORDER BY i.position) FROM quotation_items i WHERE i.quotation_id = t.id") + ","
                + "'notes', t.notes, 'requiredBy', t.required_by, 'supplierIds', t.supplier_ids,"
                + "'responses', " + arr("SELECT jsonb_agg(jsonb_build_object('supplierId', r.supplier_id, 'amount', r.amount, 'validUntil', r.valid_until, 'note', r.note, 'at', iso(r.updated_at)) ORDER BY r.created_at) FROM quotation_responses r WHERE r.quotation_id = t.id") + ","
                + "'status', t.status)" + opt("acceptedSupplierId", "t.accepted_supplier_id") + ")", NEWEST);

        def("projects", "projects", "jsonb_build_object(" + BASE + "'userId', t.user_id, 'name', t.name, 'type', t.type,"
                + "'areaSqft', t.area_sqft, 'locationId', t.location_id, 'budget', t.budget,"
                + "'materials', " + arr("SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', m.id, 'name', m.name, 'qty', m.qty, 'unit', m.unit, 'offerId', m.offer_id, 'purchased', m.purchased, 'basis', m.basis)) ORDER BY m.position) FROM project_materials m WHERE m.project_id = t.id")
                + ")", NEWEST);

        def("tickets", "support_tickets", "(jsonb_build_object(" + BASE + "'userId', t.user_id, 'name', t.name, 'email', t.email,"
                + "'subject', t.subject, 'status', t.status, 'priority', t.priority,"
                + "'messages', " + arr("SELECT jsonb_agg(jsonb_build_object('from', m.sender, 'text', m.text, 'at', iso(m.created_at)) ORDER BY m.seq) FROM ticket_messages m WHERE m.ticket_id = t.id")
                + ")" + opt("orderId", "t.order_id") + ")", NEWEST);

        def("reviews", "reviews", "jsonb_build_object(" + BASE + "'productId', t.product_id, 'userId', t.user_id, 'author', t.author,"
                + "'rating', t.rating, 'text', t.text)", NEWEST);

        def("payouts", "payouts", "jsonb_build_object(" + BASE + "'supplierId', t.supplier_id, 'amount', t.amount,"
                + "'reference', t.reference, 'status', t.status)", NEWEST);

        def("conversations", "ai_conversations", "jsonb_build_object(" + BASE + "'userId', t.user_id, 'messages', t.messages, 'state', t.state)", NEWEST);
    }

    private final Db db;

    public Views(Db db) { this.db = db; }

    public static View view(String c) {
        View v = ALL.get(c);
        if (v == null) throw ApiException.notFound("Unknown collection");
        return v;
    }

    public List<ObjectNode> list(String c, String where, Object... args) {
        View v = view(c);
        return listAs(c, v.json(), where, args);
    }

    public List<ObjectNode> listAs(String c, String json, String where, Object... args) {
        View v = view(c);
        return db.objects("SELECT (" + json + ")::text FROM " + v.from() + " WHERE " + where + " ORDER BY " + v.order(), args);
    }

    public ObjectNode get(String c, String id) {
        List<ObjectNode> r = list(c, "t.id = ?", id);
        if (r.isEmpty()) throw ApiException.notFound("Record not found");
        return r.get(0);
    }
}
