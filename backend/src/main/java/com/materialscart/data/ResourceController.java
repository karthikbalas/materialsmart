package com.materialscart.data;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.common.Db;
import com.materialscart.common.In;
import com.materialscart.security.Caller;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Resources")
public class ResourceController {
    private static final String C = "/{collection:users|suppliers|categories|brands|units|products|offers|addresses|coupons|orders|payments|deliveries|quotations|projects|tickets|reviews|payouts|conversations}";
    private final SnapshotService snapshots;
    private final ResourceService resources;
    private final Db db;

    public ResourceController(SnapshotService snapshots, ResourceService resources, Db db) {
        this.snapshots = snapshots; this.resources = resources; this.db = db;
    }

    @GetMapping("/snapshot")
    @Operation(summary = "All collections scoped to the caller; guests receive the public catalogue")
    public Map<String, List<ObjectNode>> snapshot() { return snapshots.snapshot(Caller.current()); }

    @PostMapping(C)
    public ObjectNode create(@PathVariable String collection, @RequestBody JsonNode body) { return resources.create(collection, body, Caller.current()); }

    @PatchMapping(C + "/{id}")
    public ObjectNode update(@PathVariable String collection, @PathVariable String id, @RequestBody JsonNode body) {
        return resources.update(collection, id, body, Caller.current());
    }

    @DeleteMapping(C + "/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void remove(@PathVariable String collection, @PathVariable String id) { resources.remove(collection, id, Caller.current()); }

    @GetMapping("/locations")
    public List<ObjectNode> locations() {
        return db.objects("SELECT jsonb_build_object('id', id, 'name', name, 'city', city, 'pincode', pincode, 'distanceKm', distance_km)::text FROM locations ORDER BY distance_km");
    }

    @GetMapping("/admin/audit-log")
    public List<ObjectNode> audit(@RequestParam(defaultValue = "100") int limit) {
        Caller.require().requirePermission("team");
        return db.objects("""
                SELECT jsonb_build_object('id', id, 'actorId', actor_id, 'actorRole', actor_role, 'action', action, 'entity', entity,
                'entityId', entity_id, 'details', details, 'at', iso(created_at))::text FROM audit_log ORDER BY created_at DESC LIMIT ?""",
                Math.max(1, Math.min(limit, 500)));
    }

    @GetMapping("/cart")
    public ObjectNode cart() { return loadCart(Caller.require().id()); }

    private ObjectNode loadCart(String uid) {
        String items = "COALESCE((SELECT jsonb_agg(jsonb_build_object('offerId', i.offer_id, 'qty', i.qty) ORDER BY i.created_at) FROM cart_items i WHERE i.cart_id = c.id AND i.saved = %s), '[]'::jsonb)";
        return db.objects("SELECT jsonb_build_object('items', " + items.formatted("FALSE") + ", 'saved', " + items.formatted("TRUE")
                + ", 'couponCode', c.coupon_code)::text FROM (SELECT 1) x LEFT JOIN carts c ON c.user_id = ?", uid).get(0);
    }

    @PutMapping("/cart")
    @Transactional
    public ObjectNode saveCart(@RequestBody JsonNode body) {
        String uid = Caller.require().id();
        In in = In.of(body);
        String cartId = db.str("""
                INSERT INTO carts(id, user_id, coupon_code, created_by, updated_by) VALUES (?,?,?,?,?)
                ON CONFLICT (user_id) DO UPDATE SET coupon_code = EXCLUDED.coupon_code RETURNING id""",
                Db.id(), uid, in.opt("couponCode", 40), uid, uid);
        db.update("DELETE FROM cart_items WHERE cart_id = ?", cartId);
        for (String k : List.of("items", "saved"))
            for (JsonNode n : in.list(k, 100)) {
                In i = In.of(n);
                db.update("INSERT INTO cart_items(id, cart_id, offer_id, qty, saved, created_by, updated_by) SELECT ?, ?, id, ?, ?, ?, ? FROM supplier_prices WHERE id = ? ON CONFLICT DO NOTHING",
                        Db.id(), cartId, i.pos("qty"), k.equals("saved"), uid, uid, i.req("offerId", 64));
            }
        return loadCart(uid);
    }
}
