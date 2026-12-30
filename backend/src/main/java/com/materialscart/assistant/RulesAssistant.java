package com.materialscart.assistant;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ArrayNode;
import com.fasterxml.jackson.databind.node.JsonNodeFactory;
import com.fasterxml.jackson.databind.node.ObjectNode;
import com.materialscart.catalog.Catalog;
import com.materialscart.catalog.Catalog.Listing;
import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Keyword-based assistant; a port of shared/assistant.ts. */
public final class RulesAssistant {
    private static final JsonNodeFactory J = JsonNodeFactory.instance;
    static final List<String> PROMPTS = List.of(
            "I want to construct a 1,500 sq.ft house in Coimbatore.",
            "Compare UltraTech and Dalmia cement.",
            "Find the best TMT steel for residential construction.",
            "Find affordable M-sand suppliers.");
    private static final Map<Integer, Integer> BHK = Map.of(1, 550, 2, 950, 3, 1400, 4, 2000, 5, 2600);
    private static final List<String> BUDGETS = List.of("value", "standard", "premium");
    private static final Map<String, Integer> WORDS = Map.of("one", 1, "single", 1, "two", 2, "double", 2, "three", 3, "four", 4);

    private final Catalog db;

    public RulesAssistant(Catalog db) { this.db = db; }

    private static boolean has(String re, String s) { return Pattern.compile(re).matcher(s).find(); }
    private static String find(String re, String s) { Matcher m = Pattern.compile(re).matcher(s); return m.find() ? m.group(1) : null; }

    static String num(double d) { return BigDecimal.valueOf(d).stripTrailingZeros().toPlainString(); }

    /** Indian digit grouping, e.g. 1,50,000. */
    static String group(double d) {
        String s = num(Math.round(d * 100) / 100.0);
        int dot = s.indexOf('.');
        String i = dot < 0 ? s : s.substring(0, dot), f = dot < 0 ? "" : s.substring(dot);
        if (i.length() <= 3) return s;
        String head = i.substring(0, i.length() - 3).replaceAll("(\\d)(?=(\\d\\d)+$)", "$1,");
        return head + "," + i.substring(i.length() - 3) + f;
    }

    static ObjectNode reply(String text, ObjectNode state) {
        ObjectNode r = J.objectNode();
        r.put("text", text);
        r.set("state", state);
        for (String k : List.of("suggestions", "recommendations", "categories", "checklist", "disclaimers")) r.putArray(k);
        r.put("engine", "rules");
        return r;
    }

    static ObjectNode add(ObjectNode r, String k, Collection<String> vals) {
        ArrayNode a = (ArrayNode) r.get(k);
        vals.forEach(a::add);
        return r;
    }

    static void rec(ObjectNode r, Listing l, double qty, String reason, String label, boolean estimate) {
        ((ArrayNode) r.get("recommendations")).addObject().put("productId", l.pid()).put("offerId", l.oid())
                .put("qty", qty).put("reason", reason).put("label", label).put("estimate", estimate);
    }

    private static void rec(ObjectNode r, Listing l, String reason) { rec(r, l, l.moq(), reason, l.p("name"), false); }

    static void compare(ObjectNode r, List<Listing> ls) {
        ArrayNode a = r.putArray("comparison");
        ls.forEach(l -> a.addObject().put("productId", l.pid()).put("offerId", l.oid()));
    }

    static Set<String> cats(List<Listing> ls) {
        Set<String> c = new LinkedHashSet<>();
        ls.forEach(l -> c.add(l.p("categoryId")));
        return c;
    }

    static Double parseArea(String s) {
        String n = "(\\d{1,9}(?:\\.\\d+)?)\\s*";
        String m = find(n + "(?:sq\\.?\\s*\\.?\\s*(?:ft|feet|foot)|sft|sqft|square\\s*(?:feet|foot|ft)|sq\\.?\\s*f)", s);
        if (m != null) return Double.parseDouble(m);
        m = find(n + "(?:sq\\.?\\s*m(?:et(?:er|re)s?)?|square\\s*met(?:er|re)s?)\\b", s);
        if (m != null) return (double) Math.round(Double.parseDouble(m) * 10.764);
        m = find(n + "cents?\\b", s);
        return m == null ? null : (double) Math.round(Double.parseDouble(m) * 435.6);
    }

    private static Integer parseFloors(String s) {
        String g = find("g\\s*\\+\\s*(\\d)", s);
        if (g != null) return Integer.parseInt(g) + 1;
        String n = find("(\\d|one|two|three|four|single|double)[\\s-]*(?:floors?|storeys?|stor(?:y|ies))", s);
        if (n != null) return WORDS.containsKey(n) ? WORDS.get(n) : Integer.parseInt(n);
        if (has("ground floor only|only ground|ground floor$", s)) return 1;
        return s.contains("duplex") ? 2 : null;
    }

    private static String parseBudget(String s) {
        if (has("premium|luxury|high[- ]end|top quality", s)) return "premium";
        if (has("value|budget|econom|cheap|affordable|low cost|basic", s)) return "value";
        if (has("standard|mid|medium|balanced|moderate|normal", s)) return "standard";
        return null;
    }

    private static String parseStage(String s) {
        if (has("\\b(entire|whole|full|complete|all|everything)\\b", s)) return "all";
        if (has("foundation|structure|structural|rcc", s)) return "structure";
        if (has("masonry|plaster|brickwork", s)) return "masonry";
        if (has("finish|interior", s)) return "finishing";
        return null;
    }

    private String parseLoc(String s) {
        for (var e : db.locations.entrySet()) {
            if (e.getKey().equals(Catalog.DEFAULT_LOCATION)) continue;
            String n = e.getValue().toLowerCase(Locale.ROOT);
            if (s.contains(n) || s.contains(n.replace(".", ""))) return e.getKey();
        }
        return s.contains("coimbatore") || s.contains("kovai") ? Catalog.DEFAULT_LOCATION : null;
    }

    List<Listing> options(String key, String loc) {
        List<Listing> out = new ArrayList<>();
        for (JsonNode p : db.products) {
            if (!key.equals(p.path("materialKey").asText(""))) continue;
            Listing l = db.listing(p, loc);
            if (l != null && l.available()) out.add(l);
        }
        out.sort(Comparator.comparingDouble(Listing::price));
        return out;
    }

    private void fromEstimate(ObjectNode r, List<Estimator.Line> lines, String budget, String loc) {
        Set<String> cats = new LinkedHashSet<>();
        ArrayNode check = (ArrayNode) r.get("checklist");
        for (Estimator.Line line : lines) {
            ObjectNode item = check.addObject().put("name", line.name()).put("qty", line.qty()).put("unit", line.unit());
            List<Listing> opts = options(line.key(), loc);
            if (opts.isEmpty()) { item.put("note", "No in-stock offer delivers to this location. Request a quote."); continue; }
            List<Listing> pool = opts.stream().filter(o -> o.stock() >= line.qty()).toList();
            if (pool.isEmpty()) pool = opts;
            Listing cheapest = pool.get(0), best = cheapest;
            double bestScore = Double.NEGATIVE_INFINITY;
            for (Listing o : pool) {
                int d = Math.abs(BUDGETS.indexOf(db.tier(o.p("brand"))) - BUDGETS.indexOf(budget));
                double rel = (o.price() - cheapest.price()) / cheapest.price();
                double sc = -d * 3 + o.rating() + (budget.equals("value") ? -rel * 4 : budget.equals("premium") ? o.rating() : -rel);
                if (sc > bestScore) { bestScore = sc; best = o; }
            }
            List<String> bits = new ArrayList<>();
            bits.add(db.tier(best.p("brand")).equals(budget) ? "Matches your " + budget + " preference" : "Closest available option to your " + budget + " preference");
            if (pool.size() > 1 && best == cheapest) bits.add("lowest price among " + pool.size() + " options");
            bits.add("rated " + num(best.rating()) + "/5");
            String std = best.product().path("specs").path("Standard").asText("");
            if (!std.isEmpty()) bits.add("conforms to " + std);
            bits.add(best.stock() >= line.qty() ? "full quantity in stock" : "only " + num(best.stock()) + " in stock, so a quote is advisable");
            cats.add(best.p("categoryId"));
            item.put("offerId", best.oid());
            if (line.note() != null) item.put("note", line.note());
            rec(r, best, Math.max(line.qty(), best.moq()), String.join(", ", bits) + ".", line.name(), true);
        }
        add(r, "categories", cats);
    }

    private static void put(ObjectNode o, String k, Object v) {
        if (v == null) return;
        if (v instanceof Integer i) o.put(k, i);
        else if (v instanceof Double d) o.put(k, d);
        else o.put(k, v.toString());
    }

    private ObjectNode projectFlow(ObjectNode st, String intro) {
        String loc = st.path("locationId").asText(Catalog.DEFAULT_LOCATION);
        String pre = intro.isEmpty() ? "" : intro + " ";
        boolean bath = "bathroom".equals(st.path("intent").asText());
        double area = st.path("areaSqft").asDouble(0);
        int floors = st.path("floors").asInt(0);
        String stage = st.path("stage").asText(""), budget = st.path("budget").asText("");
        if (area > 100000) {
            st.remove("areaSqft");
            return reply("For projects above 1,00,000 sq.ft, please request a bulk quote so our team can review your bill of quantities.", st.put("awaiting", "area"));
        }
        if (area <= 0) return add(reply(pre + "What is the approximate " + (bath ? "floor area of the bathroom" : "total built-up area") + " in sq.ft?", st.put("awaiting", "area")),
                "suggestions", bath ? List.of("35 sq.ft", "50 sq.ft", "80 sq.ft") : List.of("800 sq.ft", "1,200 sq.ft", "1,800 sq.ft"));
        if (!bath && floors <= 0) return add(reply(pre + "How many floors are you planning? I'll treat " + group(area) + " sq.ft as the total built-up area.", st.put("awaiting", "floors")),
                "suggestions", List.of("Ground floor only", "G+1", "G+2"));
        if (!bath && stage.isEmpty()) return add(reply(pre + "Which stage should I plan materials for?", st.put("awaiting", "stage")), "suggestions", Estimator.STAGE_LABELS);
        if (budget.isEmpty()) return add(reply(pre + "What budget and quality level do you prefer?", st.put("awaiting", "budget")),
                "suggestions", List.of("Value (economical)", "Standard", "Premium"));

        st.remove("awaiting");
        List<Estimator.Line> lines = bath ? Estimator.bathroom(area) : Estimator.house(area, floors, stage);
        String cmpKey = bath ? "toilet" : lines.stream().anyMatch(l -> l.key().equals("cement-opc")) ? "cement-opc" : lines.get(0).key();
        String what = bath ? "a " + num(area) + " sq.ft bathroom renovation"
                : "a " + group(area) + " sq.ft " + st.path("projectType").asText("house") + " (" + (floors == 1 ? "ground floor" : "G+" + (floors - 1))
                + ", " + Estimator.STAGES.get(stage).toLowerCase(Locale.ROOT) + ")";
        ObjectNode r = reply(pre + "Here is a preliminary materials checklist for " + what + " in " + db.locationName(loc) + ", with " + budget
                + "-range picks from suppliers who deliver there. Review each item before adding anything to your cart.", st);
        fromEstimate(r, lines, budget, loc);
        compare(r, options(cmpKey, loc).stream().limit(4).toList());
        add(r, "suggestions", BUDGETS.stream().filter(b -> !b.equals(budget)).map(b -> "Switch to " + b).toList());
        return add(r, "disclaimers", List.of(Estimator.ESTIMATE_NOTE,
                bath ? "Check existing plumbing points with your plumber before ordering." : Estimator.ENGINEER_NOTE));
    }

    private String describe(Listing l, List<Listing> all) {
        List<String> bits = new ArrayList<>();
        if (!l.p("grade").isEmpty()) bits.add(l.p("grade"));
        bits.add("rated " + num(l.rating()) + "/5 by " + l.product().path("reviewCount").asInt() + " buyers");
        String std = l.product().path("specs").path("Standard").asText("");
        if (!std.isEmpty()) bits.add("conforms to " + std);
        List<Listing> same = all.stream().filter(x -> x.p("unit").equals(l.p("unit"))).toList();
        if (same.size() > 1 && same.stream().allMatch(x -> x.price() >= l.price())) bits.add("lowest price in this list");
        bits.add(db.tier(l.p("brand")) + " range");
        return String.join(", ", bits) + ".";
    }

    public ObjectNode run(String message, ObjectNode prev) {
        String s = Catalog.normalize(message).trim();
        String loc = parseLoc(s);
        if (loc == null) loc = prev.path("locationId").asText(Catalog.DEFAULT_LOCATION);
        ObjectNode idle = J.objectNode().put("locationId", loc);

        if (has("^(hi|hello|hey|vanakkam|help)\\b[!. ]*$", s))
            return add(reply("Vanakkam! Tell me what you are building or which material you need, and I will find options from our catalogue.", idle), "suggestions", PROMPTS);
        if (has("^(reset|start over|restart|cancel)$", s))
            return add(reply("Sure, let us start again. What are you planning?", idle), "suggestions", PROMPTS);

        if (has("(column|beam|footing|slab|lintel)\\s*(size|thickness|depth|design|dimension)|(size|thickness|depth|design) of (the )?(column|beam|footing|slab)|how (thick|deep)|bar bending|load[- ]bearing (wall )?(remov|calculat)|remove .*wall|structural design|is it safe|safe to (build|add)", s))
            return add(add(reply("That is a structural engineering decision, so I cannot advise on it. Please consult a licensed structural engineer. Once you have approved drawings or a bar bending schedule, share the quantities and I will find suppliers and prices.", idle),
                    "suggestions", List.of(PROMPTS.get(2), PROMPTS.get(1))), "disclaimers", List.of(Estimator.ENGINEER_NOTE));

        Catalog.Parsed q = Catalog.parse(s);
        if (has("\\b(place (the |an |my )?order|buy (it|them|all|now)|checkout|pay now|purchase (it|now))\\b", s)
                && q.terms().stream().allMatch(Set.of("order", "place", "now", "it", "them", "all", "checkout", "pay", "purchase")::contains))
            return reply("I never place orders on my own. Use the \"Add to cart\" buttons on any recommendation, then review your cart and confirm at checkout.", prev.deepCopy());

        boolean isBath = has("bath|toilet renov|washroom|restroom", s) && has("renovat|remodel|redo|material|build|construct|makeover|suggest", s);
        String bhk = find("(\\d)\\s*bhk", s);
        Double area = parseArea(s);
        boolean isProject = !isBath && (bhk != null || (has("(house|home|villa|building|duplex|apartment|bungalow|veedu)", s)
                && has("(construct|build|material|estimate|plan|list|need)", s)
                && (area != null || !has("(cement|steel|tmt|sand|brick|tile|paint|pipe|wire)", s))));

        if (isBath) {
            ObjectNode st = J.objectNode().put("intent", "bathroom").put("projectType", "bathroom renovation").put("locationId", loc);
            put(st, "areaSqft", area); put(st, "budget", parseBudget(s));
            return projectFlow(st, "Happy to help with your bathroom renovation.");
        }
        if (isProject) {
            int n = bhk == null ? 0 : Integer.parseInt(bhk);
            Double a = area != null ? area : n > 0 ? (double) BHK.getOrDefault(n, 2600) : null;
            String type = n > 0 ? n + "BHK house" : s.contains("villa") ? "villa" : s.contains("duplex") ? "duplex" : "house";
            String intro = "Great, let us plan your " + type + " in " + db.locationName(loc) + "."
                    + (area == null && n > 0 ? " I have assumed about " + num(a) + " sq.ft for a " + n + "BHK; tell me the exact area any time." : "");
            ObjectNode st = J.objectNode().put("intent", "project").put("projectType", type).put("locationId", loc);
            put(st, "areaSqft", a); put(st, "floors", parseFloors(s)); put(st, "stage", parseStage(s)); put(st, "budget", parseBudget(s));
            return projectFlow(st, intro);
        }

        String intent = prev.path("intent").asText("");
        if (intent.equals("project") || intent.equals("bathroom")) {
            ObjectNode st = prev.deepCopy().put("locationId", loc);
            String aw = prev.path("awaiting").asText("");
            boolean changed = false;
            String bare = aw.equals("area") ? find("^\\D*(\\d{2,6})\\D*$", s) : null;
            Double a2 = area != null ? area : bare != null ? Double.valueOf(bare) : null;
            if (a2 != null && a2 > 0) { st.put("areaSqft", a2); changed = true; }
            Integer fl = parseFloors(s);
            if (fl == null && aw.equals("floors") && s.matches("\\d")) fl = Integer.parseInt(s);
            if (fl != null && fl > 0) { st.put("floors", fl); changed = true; }
            String b = parseBudget(s);
            if (aw.equals("stage") || (aw.isEmpty() && has("only|stage|switch|show", s))) {
                String g = parseStage(s);
                if (g != null && (aw.equals("stage") || b == null)) { st.put("stage", g); changed = true; }
            }
            if (b != null && (!aw.isEmpty() || has("switch|change|make it|show", s))) { st.put("budget", b); changed = true; }
            if (changed) return projectFlow(st, "");
            if (!aw.isEmpty() && (q.terms().isEmpty() || db.search(s, loc, false, 1).total() == 0))
                return projectFlow(st, "Sorry, I did not catch that.");
        }

        if (has("compar|\\bvs\\b|versus|difference|better", s)) return comparison(s, loc, idle);

        if (q.terms().isEmpty())
            return add(reply("Which material are you looking for? You can also describe your project, for example \"1,200 sq.ft house\".", idle), "suggestions", PROMPTS);
        List<Listing> items = db.search(s, loc, true, 30).items();
        if (items.isEmpty()) {
            boolean any = db.search(s, loc, false, 1).total() > 0;
            return add(reply(any ? "I found matching products, but none are in stock for delivery to " + db.locationName(loc) + " right now. You can request a quote and suppliers will respond."
                    : "I could not find that in our catalogue. Try another material name, or request a quote and our suppliers can source it.", idle),
                    "suggestions", List.of("Cement under 420", "TMT steel", "M-sand"));
        }
        boolean structural = items.stream().anyMatch(l -> l.p("categoryId").equals("tmt-steel"));
        boolean home = structural && has("residential|house|home", s);
        if (home) {
            List<Listing> d = items.stream().filter(l -> has("500d|550d", l.p("grade").toLowerCase(Locale.ROOT)) && l.p("unit").equals("kg")).toList();
            if (!d.isEmpty()) items = d;
        }
        List<String> cats = cats(items).stream().limit(3).toList();
        List<String> disc = structural || cats.contains("cement") ? List.of(Estimator.ENGINEER_NOTE) : List.of();

        if (has("supplier|dealer|seller|vendor|shop", s) || "price_asc".equals(q.sort())) {
            String unit = items.get(0).p("unit"), cat0 = items.get(0).p("categoryId");
            List<Listing> offers = new ArrayList<>();
            for (Listing l : items) {
                if (!l.p("categoryId").equals(cat0)) continue;
                for (var x : db.liveOffers(l.pid()))
                    if (Catalog.serves(x.supplier(), loc) && Catalog.inStock(x.offer()) && (q.maxPrice() == null || x.offer().path("price").asDouble() <= q.maxPrice()))
                        offers.add(l.with(x.offer(), x.supplier()));
            }
            offers.sort(Comparator.<Listing>comparingInt(l -> l.p("unit").equals(unit) ? 0 : 1).thenComparingDouble(Listing::price));
            ObjectNode r = reply("Here are the lowest-priced offers that deliver to " + db.locationName(loc) + ". Delivery charges depend on quantity and distance and are shown in your cart.", idle);
            for (int i = 0; i < Math.min(5, offers.size()); i++) {
                JsonNode sp = offers.get(i).supplier();
                rec(r, offers.get(i), (i == 0 ? "Lowest listed price" : "Competitively priced") + " from " + sp.path("name").asText()
                        + " (supplier rating " + num(sp.path("rating").asDouble()) + "/5), dispatch in about " + sp.path("delivery").path("dispatchDays").asInt() + " day(s).");
            }
            return add(add(r, "categories", cats), "disclaimers", disc);
        }
        List<Listing> top = items.stream().limit(4).toList();
        ObjectNode r = reply(home ? "Fe 500D and Fe 550D are commonly used for homes because the \"D\" grades offer higher ductility. These are well-rated options in our catalogue; your engineer's drawings decide the final grade."
                : "Here " + (top.size() == 1 ? "is the best match" : "are " + top.size() + " good matches") + " available for delivery to " + db.locationName(loc) + ".", idle);
        top.forEach(l -> rec(r, l, describe(l, top)));
        if (top.size() > 1) compare(r, top);
        return add(add(r, "categories", cats), "disclaimers", disc);
    }

    private ObjectNode comparison(String s, String loc, ObjectNode idle) {
        String norm = s.replaceAll("ultra\\s*tech", "ultratech");
        List<String> named = new ArrayList<>();
        String rest = norm.replaceAll("compar\\w*|versus|\\bvs\\b|difference|between|better|which|brands?", " ");
        for (JsonNode b : db.brands) {
            String name = b.path("name").asText(), lc = name.toLowerCase(Locale.ROOT), first = lc.split(" ")[0];
            if (norm.contains(lc) || (first.length() > 2 && has("\\b" + Pattern.quote(first) + "\\b", norm))) {
                named.add(name);
                rest = rest.replace(lc, " ").replace(first, " ");
            }
        }
        Catalog.Filter f = new Catalog.Filter();
        f.q = rest; f.brands = new HashSet<>(named); f.pageSize = 50;
        List<Listing> items = db.search(f, loc).items();
        final List<Listing> found = items;
        if (named.size() >= 2) {
            Listing shared = found.stream().filter(i -> named.stream().allMatch(b -> found.stream()
                    .anyMatch(j -> j.p("brand").equals(b) && j.p("subcategoryId").equals(i.p("subcategoryId"))))).findFirst().orElse(null);
            List<Listing> pool = shared == null ? found : found.stream().filter(i -> i.p("subcategoryId").equals(shared.p("subcategoryId"))).toList();
            items = named.stream().flatMap(b -> pool.stream().filter(i -> i.p("brand").equals(b)).limit(2)).toList();
        } else if (!found.isEmpty()) {
            items = found.stream().filter(i -> i.p("subcategoryId").equals(found.get(0).p("subcategoryId"))).limit(4).toList();
        }
        if (items.size() < 2)
            return add(reply("I could not find at least two matching products to compare. Which material or brands should I look at?", idle),
                    "suggestions", List.of(PROMPTS.get(1), "Compare TMT steel brands", "Compare interior paint"));
        Listing cheap = items.stream().min(Comparator.comparingDouble(Listing::price)).get();
        Listing top = items.stream().max(Comparator.comparingDouble(Listing::rating)).get();
        ObjectNode r = reply("Here is a side-by-side comparison from our catalogue. " + cheap.p("name") + " has the lowest price at ₹" + group(cheap.price())
                + ", and " + top.p("name") + " has the highest buyer rating (" + num(top.rating()) + "/5).", idle);
        compare(r, items);
        for (Listing l : items) if (l.available()) rec(r, l, describe(l, items));
        add(r, "categories", cats(items));
        if (items.stream().anyMatch(l -> Set.of("cement", "tmt-steel").contains(l.p("categoryId")))) add(r, "disclaimers", List.of(Estimator.ENGINEER_NOTE));
        return r;
    }
}
