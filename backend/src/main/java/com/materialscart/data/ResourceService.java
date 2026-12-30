package com.materialscart.data;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.auth.AuthService;
import com.materialscart.common.ApiException;
import com.materialscart.common.CatalogCache;
import com.materialscart.common.Db;
import com.materialscart.common.In;
import com.materialscart.security.Caller;
import java.math.BigDecimal;
import java.util.*;
import java.util.function.Function;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Generic CRUD with per-collection authorization and explicit field allow-lists.
 * Only fields named in each handler are ever written.
 */
@Service
public class ResourceService {
    private static final Set<String> CATALOG = Set.of("suppliers", "categories", "brands", "units", "products", "offers", "reviews");
    private static final Set<String> OWNED = Set.of("addresses", "projects", "conversations", "reviews", "tickets", "quotations");
    private static final String[] ROLES = {"customer", "contractor", "supplier", "admin", "ops", "support"};
    private static final String[] TIERS = {"value", "standard", "premium"};
    private static final Map<String, String> STAFF_PERM = Map.ofEntries(
            Map.entry("users", "customers"), Map.entry("suppliers", "suppliers"), Map.entry("categories", "catalogue"),
            Map.entry("brands", "catalogue"), Map.entry("units", "catalogue"), Map.entry("products", "catalogue"),
            Map.entry("offers", "inventory"), Map.entry("coupons", "coupons"), Map.entry("payments", "payments"),
            Map.entry("payouts", "commissions"), Map.entry("tickets", "support"), Map.entry("quotations", "quotations"),
            Map.entry("reviews", "catalogue"));

    private final Db db;
    private final Views views;
    private final AuthService auth;
    private final CatalogCache cache;

    public ResourceService(Db db, Views views, AuthService auth, CatalogCache cache) {
        this.db = db; this.views = views; this.auth = auth; this.cache = cache;
    }

    /** One write operation. */
    private final class W {
        final String coll, id, table;
        final Caller c;
        final In in;
        final ObjectNode cur;
        final Map<String, Object> cols = new LinkedHashMap<>();

        W(String coll, String id, Caller c, In in, ObjectNode cur) {
            this.coll = coll; this.id = id; this.c = c; this.in = in; this.cur = cur;
            this.table = Views.view(coll).table();
        }

        boolean create() { return cur == null; }
        boolean staff(String perm) { return c.can(perm); }
        String now(String f) { return cur == null ? "" : cur.path(f).asText(""); }

        /** Maps a field when present (or always on create if required). */
        void f(String field, String col, boolean required, Function<In, Object> fn) {
            if (in.has(field) || (create() && required)) cols.put(col, fn.apply(in));
        }
        void req(String field, String col, int max) { f(field, col, true, i -> i.req(field, max)); }
        void txt(String field, String col, int max) { f(field, col, false, i -> i.str(field, max)); }
        void num(String field, String col) { f(field, col, false, i -> i.num(field)); }
        void bool(String field, String col) { f(field, col, false, i -> i.bool(field)); }
        void en(String field, String col, boolean required, String... vals) { f(field, col, required, i -> i.oneOf(field, vals)); }

        /** Rejects attempts to change a protected field; unchanged echoes are tolerated. */
        void lock(String... fields) {
            if (create()) return;
            for (String f : fields) if (changed(f)) throw ApiException.forbidden("You cannot change " + f + ".");
        }

        boolean changed(String f) {
            if (!in.has(f)) return false;
            JsonNode a = in.node().get(f), b = cur == null ? null : cur.get(f);
            if (empty(a) && empty(b)) return false;
            if (a == null || b == null) return true;
            if (a.isNumber() && b.isNumber()) return a.decimalValue().compareTo(b.decimalValue()) != 0;
            return !a.equals(b);
        }

        void save() {
            if (create()) {
                cols.put("id", id);
                db.insert(table, cols, c.id());
            } else db.updateById(table, id, cols, c.id());
        }
    }

    private static boolean empty(JsonNode n) {
        return n == null || n.isNull() || n.isMissingNode() || (n.isTextual() && n.asText().isEmpty()) || (n.isArray() && n.isEmpty());
    }

    private static ApiException deny() { return ApiException.forbidden("You do not have permission to do this."); }

    private void gate(String coll, Caller c, boolean create) {
        Views.view(coll);
        if (c.guest() && !(create && (coll.equals("tickets") || coll.equals("quotations"))))
            throw ApiException.unauthorized("Please sign in to continue.");
        if (coll.equals("orders") || coll.equals("deliveries")) throw ApiException.forbidden("Use order and delivery actions.");
    }

    private void done(String coll, String action, String id, Caller c, In in) {
        if (CATALOG.contains(coll)) cache.invalidate();
        if (!coll.equals("conversations")) {
            List<String> fields = new ArrayList<>();
            if (in != null) in.node().fieldNames().forEachRemaining(fields::add);
            db.audit(c.id(), c.role(), action, coll, id, Map.of("fields", fields));
        }
    }

    @Transactional
    public ObjectNode create(String coll, JsonNode body, Caller c) {
        gate(coll, c, true);
        W w = new W(coll, Db.id(), c, In.of(body), null);
        authorize(w);
        String id = write(w);
        done(coll, "create", id, c, w.in);
        return result(coll, id, c);
    }

    @Transactional
    public ObjectNode update(String coll, String id, JsonNode body, Caller c) {
        gate(coll, c, false);
        ObjectNode cur = loadForWrite(coll, id, c);
        W w = new W(coll, id, c, In.of(body), cur);
        authorize(w);
        write(w);
        done(coll, "update", id, c, w.in);
        return result(coll, id, c);
    }

    private ObjectNode result(String coll, String id, Caller c) {
        ObjectNode r = views.get(coll, id);
        return coll.equals("quotations") && c.supplier() ? SnapshotService.forSupplier(r, c) : r;
    }

    private ObjectNode loadForWrite(String coll, String id, Caller c) {
        if (db.row("SELECT id FROM " + Views.view(coll).table() + " WHERE id = ? FOR UPDATE", id) == null) throw ApiException.notFound("Record not found.");
        ObjectNode cur = views.get(coll, id);
        // Do not reveal the existence of other people's private records.
        if (!c.staff()) {
            boolean mine = c.id().equals(cur.path("userId").asText(null));
            boolean hidden = switch (coll) {
                case "users" -> !c.id().equals(id);
                case "addresses", "projects", "conversations", "tickets", "payments" -> !mine;
                case "quotations" -> !mine && !(c.supplier() && contains(cur.path("supplierIds"), c.supplierId()));
                case "payouts" -> !c.ownsSupplier(cur.path("supplierId").asText());
                default -> false;
            };
            if (hidden) throw ApiException.notFound("Record not found.");
        }
        return cur;
    }

    private static boolean contains(JsonNode arr, String v) {
        for (JsonNode n : arr) if (n.asText().equals(v)) return true;
        return false;
    }

    private boolean isOwner(W w) {
        if (w.c.guest()) return false;
        String owner = w.create() ? w.in.str("userId", 64) : w.now("userId");
        if (w.create() && owner.isEmpty()) return !w.c.staff();
        return w.c.id().equals(owner);
    }

    private void authorize(W w) {
        Caller c = w.c;
        if (c.guest()) {
            if (!w.in.str("userId", 64).isEmpty()) throw ApiException.unauthorized("Please sign in to continue.");
            return;
        }
        String perm = STAFF_PERM.get(w.coll);
        if (c.staff() && perm != null && c.can(perm)) return;
        if (OWNED.contains(w.coll) && isOwner(w)) { w.lock("userId"); return; }
        if (w.coll.equals("users") && !w.create() && c.id().equals(w.id)) return;
        if (c.supplier()) {
            switch (w.coll) {
                case "offers" -> {
                    String sid = w.create() ? w.in.str("supplierId", 64) : w.now("supplierId");
                    if ((w.create() && sid.isEmpty()) || c.ownsSupplier(sid)) { w.lock("supplierId"); return; }
                }
                case "products" -> {
                    if (w.create()) return;
                    long mine = db.count("SELECT count(*) FROM supplier_prices WHERE product_id = ? AND supplier_id = ?", w.id, c.supplierId());
                    long others = db.count("SELECT count(*) FROM supplier_prices WHERE product_id = ? AND supplier_id <> ?", w.id, c.supplierId());
                    boolean creator = db.exists("SELECT 1 FROM products WHERE id = ? AND created_by = ?", w.id, c.id());
                    if (others == 0 && (mine > 0 || creator)) return;
                    throw ApiException.forbidden("This product is shared with other suppliers. Contact support to edit its details.");
                }
                case "brands" -> { if (w.create()) return; }
                case "suppliers" -> { if (!w.create() && c.ownsSupplier(w.id)) return; }
                case "quotations" -> { if (!w.create() && contains(w.cur.path("supplierIds"), c.supplierId())) return; }
                default -> { }
            }
        }
        throw deny();
    }

    private String write(W w) {
        switch (w.coll) {
            case "users" -> { return users(w); }
            case "suppliers" -> suppliers(w);
            case "categories" -> categories(w);
            case "brands" -> { w.req("name", "name", 160); w.en("tier", "tier", false, TIERS); w.save(); }
            case "units" -> {
                w.req("code", "code", 32); w.req("label", "label", 80); w.txt("short", "short_label", 32);
                w.f("step", "step", false, i -> i.pos("step"));
                w.save();
            }
            case "products" -> products(w);
            case "offers" -> offers(w);
            case "addresses" -> addresses(w);
            case "coupons" -> coupons(w);
            case "payments" -> payments(w);
            case "quotations" -> quotations(w);
            case "projects" -> projects(w);
            case "tickets" -> tickets(w);
            case "reviews" -> reviews(w);
            case "payouts" -> {
                w.req("supplierId", "supplier_id", 64);
                w.f("amount", "amount", true, i -> i.pos("amount"));
                w.txt("reference", "reference", 120);
                w.en("status", "status", false, "pending", "settled");
                w.save();
            }
            case "conversations" -> {
                if (w.create()) w.cols.put("user_id", w.c.id());
                w.f("messages", "messages", false, i -> db.json(i.list("messages", 200)));
                w.f("state", "state", false, i -> db.json(i.obj("state").node()));
                w.save();
            }
            default -> throw deny();
        }
        return w.id;
    }

    private String owner(W w) {
        String o = w.in.str("userId", 64);
        return o.isEmpty() ? w.c.id() : o;
    }

    private String location(In i) {
        String l = i.req("locationId", 64);
        if (!db.exists("SELECT 1 FROM locations WHERE id = ?", l)) throw ApiException.invalid("Unknown location");
        return l;
    }

    // ---------------- users ----------------
    private String users(W w) {
        boolean mgr = w.c.can("customers");
        In in = w.in;
        if (w.create()) {
            String role = in.oneOf("role", ROLES);
            if (Set.of("admin", "ops", "support").contains(role)) w.c.requirePermission("team");
            String pw = in.present("password") ? auth.hashPassword(in.req("password", 72)) : null;
            return auth.createUser(in.req("name", 120), in.email("email", true), in.phone("phone"), pw, role,
                    in.opt("company", 160), upper(in.opt("gstin", 20)), in.opt("supplierId", 64),
                    in.has("status") ? in.oneOf("status", "active", "suspended") : "active", w.c.id());
        }
        boolean self = w.c.id().equals(w.id);
        if (!self) {
            if (w.changed("wishlist")) throw ApiException.forbidden("You cannot change another user's wishlist.");
            if (Set.of("admin", "ops", "support").contains(w.now("role"))) w.c.requirePermission("team");
        }
        w.req("name", "name", 120);
        w.f("phone", "phone", false, i -> i.phone("phone"));
        w.f("company", "company", false, i -> i.opt("company", 160));
        w.f("gstin", "gstin", false, i -> upper(i.opt("gstin", 20)));
        String role = w.now("role");
        boolean revoke = false;
        if (!mgr) {
            w.lock("role", "status", "supplierId", "email", "password");
        } else {
            w.f("email", "email", false, i -> i.email("email", true));
            if (w.changed("status")) {
                if (self) throw ApiException.forbidden("You cannot suspend your own account.");
                w.en("status", "status", true, "active", "suspended");
                revoke = true;
            }
            if (w.changed("role")) {
                w.c.requirePermission("team");
                if (self) throw ApiException.forbidden("You cannot change your own role.");
                role = in.oneOf("role", ROLES);
                db.update("DELETE FROM user_roles WHERE user_id = ?", w.id);
                db.insert("user_roles", Map.of("user_id", w.id, "role_id", role), w.c.id());
                if (!role.equals("supplier")) w.cols.put("supplier_id", null);
                revoke = true;
            }
            if (w.changed("supplierId") && role.equals("supplier")) {
                w.cols.put("supplier_id", in.opt("supplierId", 64));
                revoke = true;
            }
            if (in.present("password")) {
                w.c.requirePermission("team");
                w.cols.put("password_hash", auth.hashPassword(in.req("password", 72)));
                revoke = true;
            }
        }
        w.save();
        if (revoke) db.update("UPDATE users SET token_version = token_version + 1 WHERE id = ?", w.id);
        var u = db.row("SELECT company, gstin FROM users WHERE id = ?", w.id);
        auth.syncCustomer(w.id, role, (String) u.get("company"), (String) u.get("gstin"), w.c.id());
        if (self && in.has("wishlist")) {
            db.update("DELETE FROM wishlists WHERE user_id = ?", w.id);
            for (String p : in.strings("wishlist", 500, 64))
                db.update("INSERT INTO wishlists(user_id, product_id, created_by, updated_by) SELECT ?, id, ?, ? FROM products WHERE id = ?", w.id, w.id, w.id, p);
        }
        return w.id;
    }

    private static String upper(String s) { return s == null ? null : s.toUpperCase(Locale.ROOT); }

    // ---------------- suppliers ----------------
    private void suppliers(W w) {
        In in = w.in;
        w.req("name", "name", 160);
        w.txt("contactName", "contact_name", 120);
        w.f("email", "email", false, i -> i.email("email", false));
        w.txt("phone", "phone", 20);
        w.f("gstin", "gstin", false, i -> upper(i.str("gstin", 20)));
        w.f("pan", "pan", false, i -> upper(i.str("pan", 20)));
        w.txt("address", "address", 500);
        w.txt("city", "city", 100);
        w.f("documents", "documents", false, i -> db.json(i.docs("documents", 20)));
        w.f("serviceAreas", "service_areas", false, i -> {
            List<String> areas = i.strings("serviceAreas", 100, 64);
            if (!new HashSet<>(db.strs("SELECT id FROM locations")).containsAll(areas)) throw ApiException.invalid("Unknown service area");
            return db.json(areas);
        });
        w.bool("codAllowed", "cod_allowed");
        if (in.present("delivery")) {
            In d = in.obj("delivery");
            Map.of("baseCharge", "base_charge", "perKm", "per_km", "perTonne", "per_tonne", "perCubicMetre", "per_cubic_metre")
                    .forEach((k, col) -> { if (d.has(k)) w.cols.put(col, d.num(k, BigDecimal.ZERO, new BigDecimal("1000000"))); });
            if (d.has("freeAbove")) w.cols.put("free_above", d.optNum("freeAbove"));
            if (d.has("dispatchDays")) w.cols.put("dispatch_days", d.integer("dispatchDays", 0, 90));
        }
        if (w.staff("suppliers")) {
            w.bool("owned", "owned");
            if (in.has("status")) { w.c.requirePermission("verification"); w.en("status", "status", false, "draft", "pending", "verified", "rejected", "suspended"); }
            w.txt("verificationNote", "verification_note", 1000);
            if (in.has("commissionRate")) {
                w.c.requirePermission("commissions");
                w.cols.put("commission_rate", in.num("commissionRate", BigDecimal.ZERO, new BigDecimal("100")));
            }
            w.f("rating", "rating", false, i -> i.num("rating", BigDecimal.ZERO, new BigDecimal("5")));
        } else {
            w.lock("commissionRate", "owned", "rating");
            if ("suspended".equals(w.now("status"))) throw ApiException.forbidden("This supplier account is suspended. Contact support.");
            if (!Set.of("draft", "rejected").contains(w.now("status")))
                w.lock("name", "contactName", "email", "phone", "gstin", "pan", "address", "city", "documents");
            if (w.changed("status")) {
                if (!"pending".equals(in.str("status")) || !Set.of("draft", "rejected").contains(w.now("status")))
                    throw ApiException.forbidden("Suppliers cannot change their verification status.");
                w.cols.put("status", "pending");
            } else w.lock("verificationNote");
        }
        w.save();
    }

    // ---------------- catalogue ----------------
    private void categories(W w) {
        In in = w.in;
        w.req("name", "name", 120);
        if (w.create() || in.has("slug")) w.cols.put("slug", In.slugify(in.str("slug", 150).isEmpty() ? in.req("name", 120) : in.str("slug", 150)));
        w.f("parentId", "parent_id", false, i -> {
            String p = i.opt("parentId", 64);
            if (p != null && !db.exists("SELECT 1 FROM categories WHERE id = ? AND parent_id IS NULL AND id <> ?", p, w.id))
                throw ApiException.invalid("parentId must reference a top-level category");
            if (p != null && db.exists("SELECT 1 FROM categories WHERE parent_id = ?", w.id))
                throw ApiException.invalid("A category with subcategories cannot become a subcategory");
            return p;
        });
        w.f("image", "image", false, i -> i.url("image"));
        w.txt("description", "description", 2000);
        w.txt("group", "nav_group", 80);
        w.f("order", "sort_order", false, i -> i.integer("order", -100000, 100000));
        w.bool("active", "active");
        w.save();
    }

    private void products(W w) {
        In in = w.in;
        w.req("name", "name", 200);
        if (w.create() || in.has("slug")) {
            String raw = in.str("slug", 150);
            String slug = In.slugify(raw.isEmpty() ? (w.create() ? in.req("name") : w.now("name")) : raw);
            if (w.create() && db.exists("SELECT 1 FROM products WHERE slug = ?", slug)) slug = slug + "-" + w.id.substring(0, 6);
            w.cols.put("slug", slug);
        }
        w.f("brand", "brand_id", true, i -> {
            String b = i.req("brand", 160);
            String id = db.str("SELECT id FROM brands WHERE name = ? OR id = ? ORDER BY (name = ?) DESC LIMIT 1", b, b, b);
            if (id == null) throw ApiException.invalid("Unknown brand: " + b);
            return id;
        });
        w.f("unit", "unit_id", true, i -> {
            String u = i.req("unit", 64);
            String id = db.str("SELECT id FROM units WHERE code = ? OR id = ? ORDER BY (code = ?) DESC LIMIT 1", u, u, u);
            if (id == null) throw ApiException.invalid("Unknown unit: " + u);
            return id;
        });
        w.f("categoryId", "category_id", true, i -> {
            String id = i.req("categoryId", 64);
            if (!db.exists("SELECT 1 FROM categories WHERE id = ? AND parent_id IS NULL", id)) throw ApiException.invalid("Unknown category");
            return id;
        });
        w.f("subcategoryId", "subcategory_id", false, i -> i.opt("subcategoryId", 64));
        w.txt("grade", "grade", 200);
        w.txt("description", "description", 5000);
        w.f("certifications", "certifications", false, i -> db.json(i.strings("certifications", 30, 1500)));
        w.f("keywords", "keywords", false, i -> db.json(i.strings("keywords", 50, 60)));
        w.f("weightKg", "weight_kg", false, i -> i.num("weightKg", BigDecimal.ZERO, new BigDecimal("100000")));
        w.f("volumeM3", "volume_m3", false, i -> i.num("volumeM3", BigDecimal.ZERO, new BigDecimal("1000")));
        w.f("gstRate", "gst_rate", false, i -> i.num("gstRate", BigDecimal.ZERO, new BigDecimal("40")));
        w.bool("active", "active");
        if (w.staff("catalogue")) {
            w.f("rating", "rating", false, i -> i.num("rating", BigDecimal.ZERO, new BigDecimal("5")));
            w.f("reviewCount", "review_count", false, i -> i.integer("reviewCount", 0, 100_000_000));
            w.f("tag", "tag", false, i -> i.opt("tag", 60));
            w.bool("trending", "trending");
            w.f("materialKey", "material_key", false, i -> i.opt("materialKey", 64));
        } else if (!w.create()) {
            w.lock("rating", "reviewCount", "trending");
        }
        w.save();
        if (db.exists("SELECT 1 FROM products p JOIN categories s ON s.id = p.subcategory_id WHERE p.id = ? AND s.parent_id IS DISTINCT FROM p.category_id", w.id))
            throw ApiException.invalid("Subcategory does not belong to the selected category");
        if (in.has("specs")) {
            JsonNode specs = in.obj("specs").node();
            if (specs.size() > 60) throw ApiException.invalid("Too many specifications");
            db.update("DELETE FROM product_specifications WHERE product_id = ?", w.id);
            int pos = 0;
            for (var it = specs.fields(); it.hasNext(); ) {
                var e = it.next();
                String k = e.getKey().trim(), val = e.getValue().isValueNode() ? e.getValue().asText().trim() : "";
                if (k.isEmpty() || k.length() > 120 || val.length() > 500) throw ApiException.invalid("Invalid specification");
                db.update("INSERT INTO product_specifications(id, product_id, spec_key, spec_value, position, created_by, updated_by) VALUES (?,?,?,?,?,?,?)",
                        Db.id(), w.id, k, val, pos++, w.c.id(), w.c.id());
            }
        }
        if (in.has("images")) {
            db.update("DELETE FROM product_images WHERE product_id = ?", w.id);
            int pos = 0;
            for (String url : in.urls("images", 12))
                db.update("INSERT INTO product_images(id, product_id, url, position, created_by, updated_by) VALUES (?,?,?,?,?,?)", Db.id(), w.id, url, pos++, w.c.id(), w.c.id());
        }
    }

    private void offers(W w) {
        In in = w.in;
        if (w.create()) {
            w.req("productId", "product_id", 64);
            w.cols.put("supplier_id", w.staff("inventory") ? in.req("supplierId", 64) : w.c.supplierId());
        } else w.lock("productId", "supplierId");
        w.f("price", "price", true, i -> i.pos("price"));
        w.f("minOrderQty", "min_order_qty", false, i -> i.pos("minOrderQty"));
        w.bool("active", "active");
        w.save();
        if (w.create()) db.update("INSERT INTO inventory(id, offer_id, created_by, updated_by) VALUES (?,?,?,?)", Db.id(), w.id, w.c.id(), w.c.id());
        Map<String, Object> inv = new LinkedHashMap<>();
        if (in.has("stock")) inv.put("stock", in.num("stock"));
        if (in.has("lowStockThreshold")) inv.put("low_stock_threshold", in.num("lowStockThreshold"));
        if (!inv.isEmpty()) db.updateWhere("inventory", "offer_id", w.id, inv, w.c.id());
        if (in.has("bulkTiers")) {
            db.update("DELETE FROM bulk_price_tiers WHERE offer_id = ?", w.id);
            for (JsonNode n : in.list("bulkTiers", 20)) {
                In t = In.of(n);
                db.update("INSERT INTO bulk_price_tiers(id, offer_id, min_qty, price, created_by, updated_by) VALUES (?,?,?,?,?,?)",
                        Db.id(), w.id, t.pos("minQty"), t.pos("price"), w.c.id(), w.c.id());
            }
        }
    }

    private void coupons(W w) {
        w.f("code", "code", true, i -> upper(i.req("code", 40)));
        w.txt("description", "description", 500);
        w.en("type", "type", true, "percent", "flat");
        w.f("value", "value", true, i -> i.pos("value"));
        w.num("minOrder", "min_order");
        w.f("maxDiscount", "max_discount", false, i -> i.optNum("maxDiscount"));
        w.f("expiresAt", "expires_at", true, i -> i.date("expiresAt", true));
        w.bool("active", "active");
        w.f("usageLimit", "usage_limit", true, i -> i.integer("usageLimit", 0, 100_000_000));
        w.f("supplierId", "supplier_id", false, i -> i.opt("supplierId", 64));
        w.save();
    }

    // ---------------- payments (admin reconciliation only) ----------------
    private void payments(W w) {
        if (w.create() || !w.c.admin()) throw ApiException.forbidden("Payments are created by checkout.");
        w.lock("amount", "status", "method", "gateway", "reference", "userId", "checkoutId", "demo");
        w.bool("reconciled", "reconciled");
        for (JsonNode n : w.in.list("refunds", 200)) {
            In r = In.of(n);
            String rid = r.req("id", 64);
            String status = r.oneOf("status", "initiated", "processing", "completed");
            String prev = db.str("SELECT status FROM refunds WHERE id = ? AND payment_id = ? FOR UPDATE", rid, w.id);
            if (prev == null) throw ApiException.badRequest("Refunds are created by order cancellations and returns.");
            if (prev.equals(status)) continue;
            if (prev.equals("completed")) throw ApiException.conflict("INVALID_TRANSITION", "A completed refund cannot be changed.");
            db.update("UPDATE refunds SET status = ?, updated_by = ? WHERE id = ?", status, w.c.id(), rid);
        }
        w.save();
    }

    // ---------------- customer-owned ----------------
    private void addresses(W w) {
        if (w.create()) w.cols.put("user_id", owner(w)); else w.lock("userId");
        w.txt("label", "label", 60);
        w.req("name", "name", 120);
        w.f("phone", "phone", true, i -> i.phone("phone"));
        w.req("line1", "line1", 300);
        w.f("locationId", "location_id", true, this::location);
        w.txt("city", "city", 100);
        w.txt("state", "state", 100);
        w.f("pincode", "pincode", false, i -> {
            String p = i.str("pincode", 10);
            if (!p.isEmpty() && !p.matches("\\d{6}")) throw ApiException.invalid("pincode must be 6 digits");
            return p;
        });
        w.bool("isDefault", "is_default");
        if (Boolean.TRUE.equals(w.cols.get("is_default")))
            db.update("UPDATE addresses SET is_default = FALSE WHERE user_id = ? AND id <> ?", w.create() ? owner(w) : w.now("userId"), w.id);
        w.save();
    }

    private void projects(W w) {
        if (w.create()) w.cols.put("user_id", owner(w));
        w.req("name", "name", 160);
        w.txt("type", "type", 80);
        w.num("areaSqft", "area_sqft");
        w.f("locationId", "location_id", true, this::location);
        w.en("budget", "budget", false, TIERS);
        w.save();
        if (w.in.has("materials")) {
            db.update("DELETE FROM project_materials WHERE project_id = ?", w.id);
            int pos = 0;
            Set<String> seen = new HashSet<>();
            for (JsonNode n : w.in.list("materials", 300)) {
                In m = In.of(n);
                String mid = m.str("id", 64);
                if (mid.isEmpty() || !seen.add(mid)) { mid = Db.id(); seen.add(mid); }
                String offer = m.opt("offerId", 64);
                if (offer != null && !db.exists("SELECT 1 FROM supplier_prices WHERE id = ?", offer)) offer = null;
                db.update("INSERT INTO project_materials(id, project_id, name, qty, unit, offer_id, purchased, basis, position, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
                        mid, w.id, m.req("name"), m.num("qty"), m.str("unit", 40), offer,
                        m.has("purchased") && m.bool("purchased"), m.has("basis") ? m.oneOf("basis", "estimate", "verified") : "estimate",
                        pos++, w.c.id(), w.c.id());
            }
        }
    }

    private void reviews(W w) {
        String product;
        if (w.create()) {
            product = w.in.req("productId", 64);
            if (!db.exists("SELECT 1 FROM products WHERE id = ?", product)) throw ApiException.invalid("Unknown product");
            if (!db.exists("SELECT 1 FROM orders o JOIN order_items i ON i.order_id = o.id WHERE o.user_id = ? AND i.product_id = ? AND o.status IN ('delivered','return_requested','returned')", w.c.id(), product))
                throw ApiException.forbidden("You can review a product after it has been delivered to you.");
            if (db.exists("SELECT 1 FROM reviews WHERE product_id = ? AND user_id = ?", product, w.c.id()))
                throw ApiException.conflict("ALREADY_REVIEWED", "You have already reviewed this product.");
            w.cols.put("product_id", product);
            w.cols.put("user_id", w.c.id());
            w.cols.put("author", w.c.name());
        } else {
            w.lock("productId", "userId");
            product = w.now("productId");
        }
        w.f("rating", "rating", true, i -> i.integer("rating", 1, 5));
        w.txt("text", "text", 2000);
        w.save();
        int oldR = w.create() ? 0 : w.cur.path("rating").asInt(), newR = (Integer) w.cols.getOrDefault("rating", oldR);
        adjustRating(product, newR - oldR, w.create() ? 1 : 0);
    }

    /** Incremental update keeps historical aggregate counts intact. */
    private void adjustRating(String productId, int sumDelta, int countDelta) {
        db.update("""
                UPDATE products SET rating = CASE WHEN review_count + ? <= 0 THEN 0
                  ELSE LEAST(5, GREATEST(0, round((rating * review_count + ?) / (review_count + ?), 2))) END,
                  review_count = GREATEST(0, review_count + ?) WHERE id = ?""", countDelta, sumDelta, countDelta, countDelta, productId);
    }

    private void tickets(W w) {
        In in = w.in;
        boolean staff = w.c.can("support");
        List<JsonNode> msgs = in.list("messages", 500);
        if (w.create()) {
            String uid = w.c.guest() ? null : staff ? in.opt("userId", 64) : w.c.id();
            w.cols.put("user_id", uid);
            String name = in.str("name", 120), email = in.email("email", false);
            if (name.isEmpty() && !w.c.guest()) name = w.c.name();
            if (email.isEmpty() && !w.c.guest()) email = w.c.email();
            if (name.isEmpty()) throw ApiException.invalid("name is required");
            if (email.isEmpty() && w.c.guest()) throw ApiException.invalid("email is required");
            w.cols.put("name", name);
            w.cols.put("email", email);
            w.req("subject", "subject", 200);
            w.en("priority", "priority", false, "low", "normal", "high");
            String order = in.opt("orderId", 64);
            if (order != null) {
                boolean ok = staff ? db.exists("SELECT 1 FROM orders WHERE id = ?", order)
                        : !w.c.guest() && db.exists("SELECT 1 FROM orders WHERE id = ? AND (user_id = ? OR supplier_id = ?)", order, w.c.id(), w.c.supplierId());
                if (!ok) throw ApiException.invalid("Unknown order");
                w.cols.put("order_id", order);
            }
            if (msgs.isEmpty()) throw ApiException.invalid("Please enter a message");
            if (!staff && msgs.size() > 5) throw ApiException.invalid("Too many messages");
            if (staff) w.en("status", "status", false, "open", "in_progress", "resolved");
            w.save();
            for (JsonNode m : msgs) message(w, In.of(m), staff);
            return;
        }
        int existing = w.cur.path("messages").size();
        List<JsonNode> added = in.has("messages") && msgs.size() > existing ? msgs.subList(existing, msgs.size()) : List.of();
        if (staff) {
            w.en("status", "status", false, "open", "in_progress", "resolved");
            w.en("priority", "priority", false, "low", "normal", "high");
            w.req("subject", "subject", 200);
        } else {
            if (added.size() > 5) throw ApiException.invalid("Too many messages");
            if (w.changed("status")) {
                String s = in.oneOf("status", "open", "resolved");
                w.cols.put("status", s);
            } else if (!added.isEmpty() && "resolved".equals(w.now("status"))) w.cols.put("status", "open");
        }
        w.save();
        for (JsonNode m : added) message(w, In.of(m), staff);
    }

    private void message(W w, In m, boolean staff) {
        String from = staff && m.has("from") ? m.oneOf("from", "customer", "staff") : staff ? "staff" : "customer";
        db.update("INSERT INTO ticket_messages(id, ticket_id, sender, text, created_by, updated_by) VALUES (?,?,?,?,?,?)",
                Db.id(), w.id, from, m.req("text", 4000), w.c.id(), w.c.id());
    }

    private List<String> quoteSuppliers(In in) {
        List<String> ids = in.strings("supplierIds", 50, 64);
        for (String s : ids) if (!db.exists("SELECT 1 FROM suppliers WHERE id = ? AND status = 'verified'", s))
            throw ApiException.invalid("Unknown supplier: " + s);
        return ids;
    }

    private void quotations(W w) {
        In in = w.in;
        boolean staff = w.c.can("quotations");
        if (w.create()) {
            w.cols.put("number", "QT" + db.count("SELECT nextval('quotation_number_seq')"));
            w.cols.put("user_id", w.c.guest() ? null : staff ? in.opt("userId", 64) : w.c.id());
            w.req("name", "name", 120);
            w.f("phone", "phone", true, i -> i.phone("phone"));
            w.f("email", "email", false, i -> i.email("email", false));
            w.f("locationId", "location_id", true, this::location);
            w.txt("notes", "notes", 3000);
            w.f("requiredBy", "required_by", false, i -> i.date("requiredBy", false));
            List<String> sids = quoteSuppliers(in);
            if (sids.isEmpty()) sids = db.strs("SELECT id FROM suppliers WHERE status = 'verified' AND jsonb_exists(service_areas, ?) ORDER BY owned DESC, rating DESC LIMIT 5", w.cols.get("location_id"));
            w.cols.put("supplier_ids", db.json(sids));
            w.cols.put("status", "open");
            w.save();
            quoteItems(w);
            return;
        }
        String status = w.now("status");
        boolean open = status.equals("open") || status.equals("quoted");
        if (staff) {
            w.txt("notes", "notes", 3000);
            w.f("requiredBy", "required_by", false, i -> i.date("requiredBy", false));
            w.f("supplierIds", "supplier_ids", false, i -> db.json(quoteSuppliers(i)));
            w.en("status", "status", false, "open", "quoted", "accepted", "closed");
            w.f("acceptedSupplierId", "accepted_supplier_id", false, i -> i.opt("acceptedSupplierId", 64));
            w.save();
            if (in.has("items")) quoteItems(w);
            for (JsonNode n : in.list("responses", 50)) { In r = In.of(n); respond(w, r.req("supplierId", 64), r); }
            return;
        }
        if (!open) throw ApiException.conflict("INVALID_TRANSITION", "This quotation is already " + status + ".");
        if (isOwner(w)) {
            w.lock("supplierIds", "locationId");
            String acc = in.opt("acceptedSupplierId", 64);
            String next = in.str("status", 16);
            if (acc != null) {
                if (!db.exists("SELECT 1 FROM quotation_responses WHERE quotation_id = ? AND supplier_id = ?", w.id, acc))
                    throw ApiException.invalid("That supplier has not responded to this quotation.");
                w.cols.put("accepted_supplier_id", acc);
                w.cols.put("status", "accepted");
            } else if (next.equals("closed")) w.cols.put("status", "closed");
            else if (w.changed("status")) throw ApiException.forbidden("You can only accept a response or close the quotation.");
            w.save();
            return;
        }
        // Invited supplier: only their own response is read from the payload.
        String sid = w.c.supplierId();
        if (!db.exists("SELECT 1 FROM suppliers WHERE id = ? AND status = 'verified'", sid))
            throw ApiException.forbidden("Only verified suppliers can respond to quotations.");
        In mine = null;
        for (JsonNode n : in.list("responses", 50)) {
            In r = In.of(n);
            if (sid.equals(r.str("supplierId", 64))) mine = r;
        }
        if (mine == null) throw ApiException.invalid("Include your response in responses.");
        respond(w, sid, mine);
        w.cols.put("status", "quoted");
        w.save();
    }

    private void respond(W w, String sid, In r) {
        db.update("""
                INSERT INTO quotation_responses(id, quotation_id, supplier_id, amount, valid_until, note, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?)
                ON CONFLICT (quotation_id, supplier_id) DO UPDATE SET amount = EXCLUDED.amount, valid_until = EXCLUDED.valid_until,
                note = EXCLUDED.note, updated_by = EXCLUDED.updated_by""",
                Db.id(), w.id, sid, r.pos("amount"), r.date("validUntil", false), r.str("note", 2000), w.c.id(), w.c.id());
    }

    private void quoteItems(W w) {
        List<JsonNode> items = w.in.list("items", 100);
        if (items.isEmpty()) throw ApiException.invalid("Add at least one item");
        db.update("DELETE FROM quotation_items WHERE quotation_id = ?", w.id);
        int pos = 0;
        for (JsonNode n : items) {
            In i = In.of(n);
            String pid = i.opt("productId", 64);
            if (pid != null && !db.exists("SELECT 1 FROM products WHERE id = ?", pid)) pid = null;
            db.update("INSERT INTO quotation_items(id, quotation_id, product_id, name, qty, unit, position, created_by, updated_by) VALUES (?,?,?,?,?,?,?,?,?)",
                    Db.id(), w.id, pid, i.req("name"), i.pos("qty"), i.str("unit", 40), pos++, w.c.id(), w.c.id());
        }
    }

    // ---------------- delete ----------------
    @Transactional
    public void remove(String coll, String id, Caller c) {
        gate(coll, c, false);
        ObjectNode cur = loadForWrite(coll, id, c);
        W w = new W(coll, id, c, In.of(cur.objectNode()), cur);
        String perm = STAFF_PERM.get(coll);
        boolean staff = perm != null && c.can(perm);
        boolean own = OWNED.contains(coll) && c.id().equals(w.now("userId"));
        switch (coll) {
            case "payments" -> throw ApiException.forbidden("Payments cannot be deleted.");
            case "users" -> {
                if (!staff) throw deny();
                if (c.id().equals(id)) throw ApiException.forbidden("You cannot delete your own account.");
                if (Set.of("admin", "ops", "support").contains(w.now("role"))) c.requirePermission("team");
                if (db.exists("SELECT 1 FROM orders WHERE user_id = ?", id))
                    throw ApiException.conflict("IN_USE", "This user has orders. Suspend the account instead.");
            }
            case "suppliers" -> {
                if (!staff) throw deny();
                if (db.exists("SELECT 1 FROM orders WHERE supplier_id = ?", id))
                    throw ApiException.conflict("IN_USE", "This supplier has orders. Suspend the supplier instead.");
            }
            case "categories" -> {
                if (!staff) throw deny();
                if (db.exists("SELECT 1 FROM products WHERE category_id = ? OR subcategory_id = ? OR subcategory_id IN (SELECT id FROM categories WHERE parent_id = ?)", id, id, id))
                    throw ApiException.conflict("IN_USE", "Move or remove the products in this category first.");
                db.update("DELETE FROM categories WHERE parent_id = ?", id);
            }
            case "units", "brands" -> {
                if (!staff) throw deny();
                String col = coll.equals("units") ? "unit_id" : "brand_id";
                if (db.exists("SELECT 1 FROM products WHERE " + col + " = ?", id))
                    throw ApiException.conflict("IN_USE", "This record is used by products.");
            }
            case "offers" -> { if (!staff && !c.ownsSupplier(w.now("supplierId"))) throw deny(); }
            case "tickets", "quotations" -> {
                if (!staff) {
                    if (!own) throw deny();
                    if (!"open".equals(w.now("status"))) throw ApiException.conflict("INVALID_TRANSITION", "Only open records can be deleted.");
                }
            }
            default -> { if (!staff && !own) throw deny(); }
        }
        db.update("DELETE FROM " + w.table + " WHERE id = ?", id);
        if (coll.equals("reviews")) adjustRating(w.now("productId"), -cur.path("rating").asInt(), -1);
        done(coll, "delete", id, c, null);
    }
}
