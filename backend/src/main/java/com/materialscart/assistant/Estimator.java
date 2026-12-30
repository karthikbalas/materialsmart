package com.materialscart.assistant;

import java.util.List;
import java.util.Map;

/** Thumb-rule quantity estimates; mirrors shared/estimate.ts. */
public final class Estimator {
    private Estimator() {}

    public static final String ESTIMATE_NOTE = "Quantities are preliminary thumb-rule estimates for a typical RCC-framed home. They are not verified quantities.";
    public static final String ENGINEER_NOTE = "Structural items such as steel grade, bar sizes and concrete mix must follow drawings approved by a licensed structural engineer.";
    public static final String PRICE_NOTE = "Prices and availability come from current supplier listings, exclude GST and delivery, and may change before checkout.";
    public static final Map<String, String> STAGES = Map.of("all", "Entire project", "structure", "Foundation & structure",
            "masonry", "Masonry & plastering", "finishing", "Finishing");
    public static final List<String> STAGE_LABELS = List.of("Entire project", "Foundation & structure", "Masonry & plastering", "Finishing");

    public record Line(String key, String name, long qty, String unit, String stage, String note) {}

    private static long up(double n, long step) { return Math.max(step, (long) Math.ceil(n / step) * step); }
    private static long up(double n) { return up(n, 1); }
    private static Line l(String k, String n, long q, String u, String s) { return new Line(k, n, q, u, s, null); }

    public static List<Line> house(double a, int floors, String stage) {
        double steel = 3.5 + Math.min(floors, 4) * 0.25;
        long baths = Math.max(1, Math.round(a / 600));
        double cement = a * 0.4;
        String S = "structure", M = "masonry", F = "finishing";
        List<Line> all = List.of(
                l("cement-opc", "Cement for RCC work (50 kg)", up(cement * 0.55), "bag", S),
                new Line("tmt", "TMT reinforcement steel", up(a * steel, 50), "kg", S, "Grade and diameters per structural drawings"),
                l("binding-wire", "Binding wire (25 kg bundle)", up((a * steel * 0.01) / 25), "bundle", S),
                l("m-sand", "M-Sand", up((a * 1.8 * 45) / 1000), "tonne", S),
                l("aggregate", "20 mm coarse aggregate", up((a * 1.35 * 43) / 1000), "tonne", S),
                l("cement-ppc", "Cement for masonry & plaster (50 kg)", up(cement * 0.45), "bag", M),
                l("bricks", "Bricks", up(a * 8, 500), "piece", M),
                l("p-sand", "P-Sand for plastering", up((a * 0.6 * 45) / 1000), "tonne", M),
                l("waterproof", "Integral waterproofing (5 L)", up((cement * 0.3 * 0.2) / 5), "piece", M),
                l("floor-tiles", "Floor tiles (incl. 10% wastage)", up(a * 1.1, 10), "sqft", F),
                l("adhesive", "Tile adhesive (20 kg)", up((a * 1.1) / 50), "bag", F),
                l("putty", "Wall putty (40 kg)", up((a * 3) / 15 / 40), "bag", F),
                l("paint-int", "Interior emulsion", up((a * 3) / 120), "litre", F),
                l("paint-ext", "Exterior emulsion", up((a * 1.2) / 60), "litre", F),
                l("cpvc", "CPVC pipe 1\" (3 m)", up(a / 60), "piece", F),
                l("swr", "SWR drainage pipe (3 m)", up(a / 120), "piece", F),
                l("toilet", "Water closet", baths, "piece", F),
                l("wire-light", "Electrical wire 1.5 sq mm (90 m)", up(a / 250), "coil", F),
                l("wire", "Electrical wire 2.5 sq mm (90 m)", up(a / 350), "coil", F),
                l("switch", "Modular switches (box of 20)", up(a / 400), "box", F),
                l("db", "Distribution board", Math.max(1, floors), "piece", F));
        return "all".equals(stage) ? all : all.stream().filter(x -> x.stage().equals(stage)).toList();
    }

    public static List<Line> bathroom(double floor) {
        double wall = Math.round(4 * Math.sqrt(floor) * 7 * 0.9);
        String F = "finishing";
        return List.of(
                l("waterproof-coat", "Waterproof coating", up((floor + 30) / 80), "bucket", F),
                l("antiskid-tiles", "Anti-skid floor tiles", up(floor * 1.1, 10), "sqft", F),
                l("wall-tiles", "Wall tiles (7 ft height)", up(wall * 1.1, 10), "sqft", F),
                l("adhesive", "Tile adhesive (20 kg)", up((floor + wall) / 50), "bag", F),
                l("grout", "Epoxy grout (5 kg)", up((floor + wall) / 250), "bucket", F),
                l("cpvc", "CPVC pipe (3 m)", 6, "piece", F),
                l("swr", "SWR drainage pipe (3 m)", 2, "piece", F),
                new Line("toilet", "Water closet", 1, "piece", F, "Check trap type and rough-in distance"),
                l("tap", "Taps", 3, "piece", F),
                l("shower", "Shower", 1, "piece", F));
    }
}
