package com.materialscart.catalog;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** In-memory view of the live catalogue with search semantics matching shared/catalog.ts. */
public final class Catalog {
    public static final String DEFAULT_LOCATION = "coimbatore";
    public static final Set<String> SORTS = Set.of("relevance", "price_asc", "price_desc", "rating", "newest");

    private static final Set<String> STOP = Set.of(("i want need find show me the a an for of in to buy get best good cheap cheapest affordable low lowest "
            + "price prices cost rate rates under below less than within rs inr rupees suppliers supplier dealers dealer near with and or is what which "
            + "please some construction residential house home building material materials quality premium top rated brand brands per my looking give "
            + "suggest recommend economical budget highest luxury coimbatore").split(" "));
    private static final Map<String, String> SYN = new HashMap<>();
    static {
        String[] p = ("rod=tmt rods=tmt rebar=tmt sariya=tmt kambi=tmt msand=m-sand psand=p-sand jelly=aggregate jalli=aggregate gravel=aggregate "
                + "metal=aggregate manal=sand tile=tiles brick=bricks block=blocks pipe=pipes wire=wires cable=wires cables=wires commode=toilet "
                + "closet=toilet faucet=tap leakage=waterproofing leak=waterproofing seepage=waterproofing paints=paint").split(" ");
        for (String s : p) { String[] kv = s.split("="); SYN.put(kv[0], kv[1]); }
    }
    private static final Pattern MAX = Pattern.compile("(?:under|below|less than|within|upto|up to|max)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d+(?:\\.\\d+)?)");
    private static final Pattern MIN = Pattern.compile("(?:above|over|more than|min)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d+(?:\\.\\d+)?)");

    public record Parsed(List<String> terms, Double maxPrice, Double minPrice, String sort, boolean premium) {}

    public record Listing(JsonNode product, JsonNode offer, JsonNode supplier, int offerCount, boolean available, JsonNode category) {
        public double price() { return offer.path("price").asDouble(); }
        public double stock() { return offer.path("stock").asDouble(); }
        public double moq() { return offer.path("minOrderQty").asDouble(); }
        public double rating() { return product.path("rating").asDouble(); }
        public String pid() { return product.path("id").asText(); }
        public String oid() { return offer.path("id").asText(); }
        public String p(String f) { return product.path(f).asText(""); }
        public Listing with(JsonNode o, JsonNode s) { return new Listing(product, o, s, offerCount, available, category); }
        public ObjectNode json() {
            ObjectNode n = JsonNodeFactory.instance.objectNode();
            n.set("product", product); n.set("offer", offer); n.set("supplier", supplier);
            n.put("offerCount", offerCount); n.put("available", available);
            if (category != null) n.set("category", category);
            return n;
        }
    }

    public record OfferRef(JsonNode offer, JsonNode supplier) {}

    public static final class Filter {
        public String q = "";
        public String category, sub, sort;
        public Set<String> brands = Set.of(), suppliers = Set.of();
        public Double minPrice, maxPrice;
        public boolean availableOnly;
        public int page = 1, pageSize = 12;
    }

    public record Result(List<Listing> items, int total, int page, int pages, int pageSize, String sort, Parsed parsed) {}

    public final List<? extends JsonNode> products, brands;
    public final Map<String, JsonNode> categories = new LinkedHashMap<>(), suppliers = new LinkedHashMap<>(), byId = new LinkedHashMap<>();
    public final Map<String, String> locations;
    private final Map<String, List<OfferRef>> offers = new HashMap<>();
    private final Map<String, String> tiers = new HashMap<>();

    public Catalog(List<? extends JsonNode> products, List<? extends JsonNode> offerList, List<? extends JsonNode> supplierList,
                   List<? extends JsonNode> categoryList, List<? extends JsonNode> brands, Map<String, String> locations) {
        this.products = products; this.brands = brands; this.locations = locations;
        products.forEach(p -> byId.put(p.path("id").asText(), p));
        categoryList.forEach(c -> categories.put(c.path("id").asText(), c));
        supplierList.forEach(s -> suppliers.put(s.path("id").asText(), s));
        brands.forEach(b -> tiers.put(b.path("name").asText(), b.path("tier").asText()));
        for (JsonNode o : offerList) {
            JsonNode s = suppliers.get(o.path("supplierId").asText());
            if (o.path("active").asBoolean() && s != null && "verified".equals(s.path("status").asText()))
                offers.computeIfAbsent(o.path("productId").asText(), k -> new ArrayList<>()).add(new OfferRef(o, s));
        }
        offers.values().forEach(l -> l.sort(Comparator.comparingDouble(x -> x.offer().path("price").asDouble())));
    }

    public String tier(String brand) { return tiers.getOrDefault(brand, "standard"); }
    public String locationName(String id) { return locations.getOrDefault(id, locations.getOrDefault(DEFAULT_LOCATION, id)); }
    public List<OfferRef> liveOffers(String pid) { return offers.getOrDefault(pid, List.of()); }

    public static boolean serves(JsonNode s, String loc) {
        for (JsonNode a : s.path("serviceAreas")) if (a.asText().equals(loc)) return true;
        return false;
    }

    public static boolean inStock(JsonNode o) {
        return o.path("active").asBoolean() && o.path("stock").asDouble() >= Math.max(1, o.path("minOrderQty").asDouble());
    }

    public Listing listing(JsonNode p, String loc, Set<String> only) {
        List<OfferRef> all = liveOffers(p.path("id").asText());
        if (!only.isEmpty()) all = all.stream().filter(x -> only.contains(x.supplier().path("id").asText())).toList();
        if (all.isEmpty()) return null;
        OfferRef good = all.stream().filter(x -> serves(x.supplier(), loc) && inStock(x.offer())).findFirst().orElse(null);
        OfferRef pick = good != null ? good : all.stream().filter(x -> serves(x.supplier(), loc)).findFirst().orElse(all.get(0));
        return new Listing(p, pick.offer(), pick.supplier(), all.size(), good != null, categories.get(p.path("categoryId").asText()));
    }

    public Listing listing(JsonNode p, String loc) { return listing(p, loc, Set.of()); }

    public static String normalize(String q) { return q.toLowerCase(Locale.ROOT).replaceAll("(\\d),(\\d)", "$1$2"); }

    public static Parsed parse(String q) {
        String s = normalize(q == null ? "" : q).replaceAll("\\bm[\\s-]?sand\\b", "m-sand").replaceAll("\\bp[\\s-]?sand\\b", "p-sand")
                .replaceAll("ultra\\s+tech", "ultratech");
        Double max = null, min = null;
        Matcher m = MAX.matcher(s);
        if (m.find()) { max = Double.parseDouble(m.group(1)); s = s.replace(m.group(), " "); }
        m = MIN.matcher(s);
        if (m.find()) { min = Double.parseDouble(m.group(1)); s = s.replace(m.group(), " "); }
        String sort = null;
        if (Pattern.compile("cheap|affordable|lowest|low cost|low price|budget|economical").matcher(s).find()) sort = "price_asc";
        else if (Pattern.compile("top rated|highest rated|best").matcher(s).find()) sort = "rating";
        boolean premium = s.contains("premium") || s.contains("luxury");
        List<String> terms = new ArrayList<>();
        for (String t : s.split("[^a-z0-9.-]+")) {
            t = t.replaceAll("^[.-]+|[.-]+$", "");
            if (!t.isEmpty() && !STOP.contains(t) && terms.size() < 20) terms.add(SYN.getOrDefault(t, t));
        }
        return new Parsed(terms, max, min, sort, premium);
    }

    private String catName(String id) {
        JsonNode c = categories.get(id);
        return c == null ? "" : c.path("name").asText().toLowerCase(Locale.ROOT);
    }

    public double score(JsonNode p, List<String> terms) {
        if (terms.isEmpty()) return 1;
        String cat = catName(p.path("categoryId").asText()) + " " + catName(p.path("subcategoryId").asText());
        String name = (p.path("name").asText() + " " + p.path("brand").asText()).toLowerCase(Locale.ROOT);
        StringBuilder kwb = new StringBuilder(), rb = new StringBuilder(p.path("grade").asText()).append(' ');
        p.path("keywords").forEach(k -> kwb.append(k.asText()).append(' '));
        p.path("specs").forEach(v -> rb.append(v.asText()).append(' '));
        String kw = kwb.toString().toLowerCase(Locale.ROOT);
        String rest = rb.append(p.path("description").asText()).toString().toLowerCase(Locale.ROOT);
        int score = 0, hits = 0;
        for (String raw : terms) {
            String t = raw.length() > 3 && raw.endsWith("s") ? raw.substring(0, raw.length() - 1) : raw;
            int sc = (name.contains(t) ? 5 : 0) + (kw.contains(t) ? 4 : 0) + (cat.contains(t) ? 3 : 0) + (rest.contains(t) ? 1 : 0);
            if (sc > 0) { hits++; score += sc; }
        }
        return hits == 0 ? 0 : score * Math.pow((double) hits / terms.size(), 2);
    }

    private String resolveCategory(String key, boolean child, String parent) {
        for (JsonNode c : categories.values()) {
            boolean isChild = c.hasNonNull("parentId");
            if (isChild != child) continue;
            if (parent != null && !parent.equals(c.path("parentId").asText())) continue;
            if (key.equals(c.path("slug").asText()) || key.equals(c.path("id").asText())) return c.path("id").asText();
        }
        return "\0none";
    }

    private record Scored(JsonNode p, double score, Listing l) {}

    public Result search(Filter f, String loc) {
        Parsed q = parse(f.q);
        String cat = f.category == null || f.category.isBlank() ? null : resolveCategory(f.category, false, null);
        String sub = f.sub == null || f.sub.isBlank() ? null : resolveCategory(f.sub, true, cat);
        List<Scored> scored = new ArrayList<>();
        for (JsonNode p : products) {
            String cid = p.path("categoryId").asText();
            JsonNode c = categories.get(cid);
            if (!p.path("active").asBoolean() || c == null || !c.path("active").asBoolean()) continue;
            if (cat != null && !cat.equals(cid)) continue;
            if (sub != null && !sub.equals(p.path("subcategoryId").asText())) continue;
            double sc = score(p, q.terms());
            if (sc > 0) scored.add(new Scored(p, sc, null));
        }
        if (q.terms().size() > 1 && !scored.isEmpty()) {
            double top = scored.stream().mapToDouble(Scored::score).max().orElse(0);
            scored.removeIf(x -> x.score() < top * 0.35);
        }
        Double min = f.minPrice != null ? f.minPrice : q.minPrice(), max = f.maxPrice != null ? f.maxPrice : q.maxPrice();
        Set<String> brandsLc = new HashSet<>();
        f.brands.forEach(b -> brandsLc.add(b.toLowerCase(Locale.ROOT)));
        List<Scored> rows = new ArrayList<>();
        for (Scored x : scored) {
            Listing l = listing(x.p(), loc, f.suppliers);
            if (l == null) continue;
            if (!brandsLc.isEmpty() && !brandsLc.contains(l.p("brand").toLowerCase(Locale.ROOT))) continue;
            if ((min != null && l.price() < min) || (max != null && l.price() > max)) continue;
            if (f.availableOnly && !l.available()) continue;
            rows.add(new Scored(x.p(), x.score(), l));
        }
        String sort = f.sort != null && !f.sort.equals("relevance") ? f.sort : q.sort() != null ? q.sort() : "relevance";
        Comparator<Scored> cmp = switch (sort) {
            case "price_asc" -> Comparator.comparingDouble(x -> x.l().price());
            case "price_desc" -> Comparator.comparingDouble(x -> -x.l().price());
            case "rating" -> Comparator.comparingDouble(x -> -x.l().rating());
            case "newest" -> Comparator.comparing((Scored x) -> x.l().p("createdAt")).reversed();
            default -> Comparator.<Scored>comparingInt(x -> x.l().available() ? 0 : 1)
                    .thenComparingInt(x -> q.premium() && "premium".equals(tier(x.l().p("brand"))) ? 0 : 1)
                    .thenComparingDouble(x -> -x.score())
                    .thenComparingInt(x -> x.p().path("trending").asBoolean() ? 0 : 1)
                    .thenComparingInt(x -> -x.p().path("reviewCount").asInt());
        };
        rows.sort(cmp);
        int size = Math.max(1, f.pageSize);
        int pages = Math.max(1, (rows.size() + size - 1) / size);
        int page = Math.min(Math.max(1, f.page), pages);
        int from = (page - 1) * size;
        return new Result(rows.subList(from, Math.min(rows.size(), from + size)).stream().map(Scored::l).toList(),
                rows.size(), page, pages, size, sort, q);
    }

    public Result search(String q, String loc, boolean availableOnly, int size) {
        Filter f = new Filter();
        f.q = q; f.availableOnly = availableOnly; f.pageSize = size;
        return search(f, loc);
    }
}
