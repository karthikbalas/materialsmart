package com.materialscart.order;

import com.materialscart.common.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Server-side pricing. Mirrors shared/pricing.ts so the amount charged equals the amount shown in the cart.
 * Arithmetic follows the same IEEE-754 steps and rounding as the client; results are emitted as 2-dp decimals.
 */
public final class Pricing {
    private Pricing() {}

    public static final double EXPRESS_MULTIPLIER = 1.5;
    public static final BigDecimal COD_LIMIT = new BigDecimal("50000");

    public record Vehicle(String type, double maxKg, double maxM3, double factor) {}

    public static final List<Vehicle> VEHICLES = List.of(
            new Vehicle("Tata Ace", 750, 3, 1), new Vehicle("Mini truck", 1500, 5, 1.2),
            new Vehicle("LCV", 4000, 12, 1.5), new Vehicle("Lorry", 10000, 20, 1.9),
            new Vehicle("Taurus", 25000, 30, 2.4));

    public record Tier(double minQty, double price) {}
    public record DeliveryConfig(double baseCharge, double perKm, double perTonne, double perCubicMetre, Double freeAbove, int dispatchDays) {}
    public record SupplierTerms(String id, String name, double commissionRate, boolean codAllowed, DeliveryConfig delivery) {}
    public record Line(String offerId, String supplierId, double basePrice, List<Tier> tiers, double qty, double gstRate, double weightKg, double volumeM3) {}
    public record Coupon(String code, String type, double value, double minOrder, Double maxDiscount, Instant expiresAt,
                         boolean active, int usageLimit, int used, String supplierId) {
        boolean appliesTo(String sid) { return supplierId == null || supplierId.equals(sid); }
    }

    public record DeliveryQuote(BigDecimal charge, String vehicle, int trips, int days) {}
    public record PricedLine(Line line, BigDecimal unitPrice, BigDecimal total) {}
    public record Group(SupplierTerms supplier, List<PricedLine> lines, BigDecimal subtotal, BigDecimal discount, BigDecimal tax,
                        DeliveryQuote delivery, BigDecimal total, BigDecimal commission) {}
    public record Cart(List<Group> groups, BigDecimal subtotal, BigDecimal discount, BigDecimal tax, BigDecimal deliveryCharge, BigDecimal total) {}

    static double round2(double n) { return Math.floor((n + Math.ulp(1.0)) * 100 + 0.5) / 100; }

    static BigDecimal money(double n) { return BigDecimal.valueOf(n).setScale(2, RoundingMode.HALF_UP); }

    public static double unitPrice(double base, List<Tier> tiers, double qty) {
        double p = base;
        for (Tier t : tiers) if (qty >= t.minQty() && t.price() < p) p = t.price();
        return p;
    }

    public static DeliveryQuote deliveryQuote(DeliveryConfig d, double km, double weightKg, double volumeM3, double subtotal, boolean express) {
        Vehicle v = VEHICLES.stream().filter(x -> weightKg <= x.maxKg() && volumeM3 <= x.maxM3()).findFirst().orElse(null);
        int trips = 1;
        if (v == null) {
            v = VEHICLES.get(VEHICLES.size() - 1);
            trips = (int) Math.ceil(Math.max(weightKg / v.maxKg(), volumeM3 / v.maxM3()));
        }
        double charge = (d.baseCharge() * v.factor() + d.perKm() * km) * trips + (weightKg / 1000) * d.perTonne() + volumeM3 * d.perCubicMetre();
        if (d.freeAbove() != null && subtotal >= d.freeAbove()) charge = 0;
        if (express) charge = Math.max(charge, d.baseCharge()) * EXPRESS_MULTIPLIER;
        int days = d.dispatchDays() + (km > 150 ? 2 : km > 40 ? 1 : 0);
        return new DeliveryQuote(money(Math.floor(charge + 0.5)), v.type(), trips, express ? Math.max(1, days - 1) : days);
    }

    public static String couponError(Coupon c, double subtotal, Instant now) {
        if (c == null || !c.active()) return "This coupon code is not valid.";
        if (c.expiresAt().plus(Duration.ofDays(1)).isBefore(now)) return "This coupon has expired.";
        if (c.used() >= c.usageLimit()) return "This coupon has reached its usage limit.";
        if (subtotal <= 0) return "This coupon does not apply to the items in your cart.";
        if (subtotal < c.minOrder()) return "Add items worth ₹" + (long) Math.ceil(c.minOrder() - subtotal) + " more to use this coupon.";
        return null;
    }

    public static double couponDiscount(Coupon c, double subtotal) {
        double raw = "percent".equals(c.type()) ? (subtotal * c.value()) / 100 : c.value();
        return round2(Math.min(Math.min(subtotal, c.maxDiscount() == null ? Double.POSITIVE_INFINITY : c.maxDiscount()), raw));
    }

    public static BigDecimal commission(double subtotal, double discount, double ratePercent) {
        return money(round2(((subtotal - discount) * ratePercent) / 100));
    }

    public static String codBlocker(List<SupplierTerms> suppliers, BigDecimal total) {
        for (SupplierTerms s : suppliers) if (!s.codAllowed()) return s.name() + " does not accept cash on delivery.";
        if (total.compareTo(COD_LIMIT) > 0) return "Cash on delivery is limited to ₹50,000.";
        return null;
    }

    /** @param couponRequested true when the buyer supplied a code (coupon may then be null if unknown) */
    public static Cart price(List<Line> lines, Map<String, SupplierTerms> suppliers, double km, boolean couponRequested,
                             Coupon coupon, boolean express, Instant now) {
        Map<String, List<Line>> bySupplier = new LinkedHashMap<>();
        for (Line l : lines) bySupplier.computeIfAbsent(l.supplierId(), k -> new ArrayList<>()).add(l);

        Map<String, Double> subs = new LinkedHashMap<>();
        bySupplier.forEach((sid, ls) -> {
            double s = 0;
            for (Line l : ls) s += round2(unitPrice(l.basePrice(), l.tiers(), l.qty()) * l.qty());
            subs.put(sid, round2(s));
        });

        double eligible = 0, totalDiscount = 0;
        if (couponRequested) {
            if (coupon != null) for (var e : subs.entrySet()) if (coupon.appliesTo(e.getKey())) eligible += e.getValue();
            String err = couponError(coupon, eligible, now);
            if (err != null) throw new ApiException(400, "INVALID_COUPON", err);
            totalDiscount = couponDiscount(coupon, eligible);
        }

        List<Group> groups = new ArrayList<>();
        double tSub = 0, tDisc = 0, tTax = 0, tDel = 0, tTot = 0;
        for (var e : bySupplier.entrySet()) {
            SupplierTerms sup = suppliers.get(e.getKey());
            double sub = subs.get(e.getKey());
            double disc = totalDiscount > 0 && coupon.appliesTo(e.getKey()) ? round2((totalDiscount * sub) / eligible) : 0;
            double ratio = sub != 0 ? 1 - disc / sub : 1;
            double tax = 0, w = 0, v = 0;
            List<PricedLine> priced = new ArrayList<>();
            for (Line l : e.getValue()) {
                double up = unitPrice(l.basePrice(), l.tiers(), l.qty());
                double lt = round2(up * l.qty());
                tax += (lt * ratio * l.gstRate()) / 100;
                w += l.weightKg() * l.qty();
                v += l.volumeM3() * l.qty();
                priced.add(new PricedLine(l, money(up), money(lt)));
            }
            tax = round2(tax);
            DeliveryQuote dq = deliveryQuote(sup.delivery(), km, w, v, sub, express);
            double del = dq.charge().doubleValue();
            double total = round2(sub - disc + tax + del);
            groups.add(new Group(sup, priced, money(sub), money(disc), money(tax), dq, money(total), commission(sub, disc, sup.commissionRate())));
            tSub += sub; tDisc += disc; tTax += tax; tDel += del; tTot += total;
        }
        return new Cart(groups, money(round2(tSub)), money(round2(tDisc)), money(round2(tTax)), money(round2(tDel)), money(round2(tTot)));
    }
}
