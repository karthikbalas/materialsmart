package com.materialscart.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.common.ApiException;
import com.materialscart.common.CatalogCache;
import com.materialscart.common.Db;
import com.materialscart.data.SnapshotService;
import com.materialscart.data.Views;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.*;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/catalog")
@Tag(name = "Catalogue")
public class CatalogController {
    private final Views views;
    private final Db db;
    private final CatalogCache cache;

    public CatalogController(Views views, Db db, CatalogCache cache) { this.views = views; this.db = db; this.cache = cache; }

    public Catalog load() { return load(null); }

    private Catalog load(String productId) {
        Map<String, String> locs = new LinkedHashMap<>();
        db.rows("SELECT id, name FROM locations ORDER BY distance_km").forEach(r -> locs.put((String) r.get("id"), (String) r.get("name")));
        return new Catalog(
                productId == null ? views.list("products", SnapshotService.LIVE_PRODUCT) : views.list("products", SnapshotService.LIVE_PRODUCT + " AND t.id = ?", productId),
                productId == null ? views.list("offers", SnapshotService.LIVE_OFFER) : views.list("offers", SnapshotService.LIVE_OFFER + " AND t.product_id = ?", productId),
                views.listAs("suppliers", Views.SUPPLIER_PUBLIC, "t.status = 'verified'"),
                views.list("categories", "t.active"), views.list("brands", "TRUE"), locs);
    }

    private static Set<String> csv(String s) {
        Set<String> out = new LinkedHashSet<>();
        if (s != null) for (String x : s.split(",")) if (!x.isBlank()) out.add(x.trim());
        return out;
    }

    private String loc(String location) {
        if (location == null || location.isBlank()) return Catalog.DEFAULT_LOCATION;
        if (!db.exists("SELECT 1 FROM locations WHERE id = ?", location)) throw ApiException.invalid("Unknown location");
        return location;
    }

    @GetMapping("/products")
    public JsonNode search(@RequestParam(defaultValue = "") String q,
                           @RequestParam(required = false) String category,
                           @RequestParam(required = false) String subcategory,
                           @RequestParam(required = false) String brand,
                           @RequestParam(required = false) String supplier,
                           @RequestParam(required = false) Double minPrice,
                           @RequestParam(required = false) Double maxPrice,
                           @RequestParam(required = false) String location,
                           @RequestParam(required = false) String sort,
                           @RequestParam(defaultValue = "false") boolean availableOnly,
                           @RequestParam(defaultValue = "1") int page,
                           @RequestParam(defaultValue = "12") int pageSize) {
        if (q.length() > 200) throw ApiException.invalid("q is too long");
        if (sort != null && !sort.isBlank() && !Catalog.SORTS.contains(sort))
            throw ApiException.invalid("sort must be one of relevance, price_asc, price_desc, rating, newest");
        if (page < 1 || pageSize < 1 || pageSize > 100) throw ApiException.invalid("page must be >= 1 and pageSize between 1 and 100");
        if (minPrice != null && maxPrice != null && minPrice > maxPrice) throw ApiException.invalid("minPrice cannot exceed maxPrice");
        String key = String.join("\u0001", "list", q, String.valueOf(category), String.valueOf(subcategory), String.valueOf(brand),
                String.valueOf(supplier), String.valueOf(minPrice), String.valueOf(maxPrice), String.valueOf(location),
                String.valueOf(sort), String.valueOf(availableOnly), String.valueOf(page), String.valueOf(pageSize));
        return cache.get(key, () -> {
            String l = loc(location);
            Catalog.Filter f = new Catalog.Filter();
            f.q = q; f.category = category; f.sub = subcategory; f.brands = csv(brand); f.suppliers = csv(supplier);
            f.minPrice = minPrice; f.maxPrice = maxPrice; f.sort = sort == null || sort.isBlank() ? null : sort;
            f.availableOnly = availableOnly; f.page = page; f.pageSize = pageSize;
            Catalog.Result r = load().search(f, l);
            ObjectNode out = JsonNodeFactory.instance.objectNode();
            ArrayNode items = out.putArray("items");
            r.items().forEach(i -> items.add(i.json()));
            out.put("total", r.total()).put("page", r.page()).put("pages", r.pages()).put("pageSize", r.pageSize()).put("sort", r.sort());
            return out;
        });
    }

    @GetMapping("/products/{slug}")
    public JsonNode detail(@PathVariable String slug, @RequestParam(required = false) String location) {
        return cache.get("detail\u0001" + slug + "\u0001" + location, () -> {
            String l = loc(location);
            String id = db.str("SELECT id FROM products WHERE slug = ? AND active", slug);
            if (id == null) throw ApiException.notFound("Product not found");
            Catalog c = load(id);
            JsonNode p = c.byId.get(id);
            if (p == null) throw ApiException.notFound("Product not found");
            ObjectNode out = JsonNodeFactory.instance.objectNode();
            out.set("product", p);
            out.set("category", c.categories.get(p.path("categoryId").asText()));
            JsonNode sub = c.categories.get(p.path("subcategoryId").asText());
            if (sub != null) out.set("subcategory", sub);
            Catalog.Listing best = c.listing(p, l);
            if (best != null) out.set("listing", best.json());
            ArrayNode offers = out.putArray("offers");
            for (var o : c.liveOffers(id)) {
                ObjectNode n = offers.addObject();
                n.set("offer", o.offer()); n.set("supplier", o.supplier());
                n.put("available", Catalog.serves(o.supplier(), l) && Catalog.inStock(o.offer()));
            }
            out.putArray("reviews").addAll(views.list("reviews", "t.product_id = ?", id));
            return out;
        });
    }
}
