package com.materialscart.order;

import static org.junit.jupiter.api.Assertions.*;

import com.materialscart.common.ApiException;
import com.materialscart.order.Pricing.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;

class PricingTest {
    static final Instant NOW = Instant.parse("2026-12-01T00:00:00Z");
    static final DeliveryConfig DC = new DeliveryConfig(300, 20, 100, 50, 50000.0, 1);
    static final Map<String, SupplierTerms> SUP = Map.of(
            "a", new SupplierTerms("a", "A", 5, true, DC),
            "b", new SupplierTerms("b", "B", 10, false, DC));

    static void eq(String expected, BigDecimal actual) {
        assertEquals(0, new BigDecimal(expected).compareTo(actual), "expected " + expected + " but was " + actual);
    }

    static Coupon coupon(String type, double value, double min, Double max, String sid) {
        return new Coupon("C", type, value, min, max, NOW.plus(10, ChronoUnit.DAYS), true, 10, 0, sid);
    }

    @Test
    void bulkTiersPickLowestApplicablePrice() {
        var tiers = List.of(new Tier(100, 390), new Tier(300, 380), new Tier(500, 450));
        assertEquals(400, Pricing.unitPrice(400, tiers, 99));
        assertEquals(390, Pricing.unitPrice(400, tiers, 100));
        assertEquals(380, Pricing.unitPrice(400, tiers, 600));
    }

    @Test
    void deliveryChargeDependsOnVehicleDistanceAndSpeed() {
        // 1000 kg -> Mini truck (1.2): 360 + 200 + 100 + 50 = 710
        DeliveryQuote q = Pricing.deliveryQuote(DC, 10, 1000, 1, 8000, false);
        assertEquals("Mini truck", q.vehicle());
        eq("710", q.charge());
        eq("0", Pricing.deliveryQuote(DC, 10, 1000, 1, 50000, false).charge());
        eq("450", Pricing.deliveryQuote(DC, 10, 1000, 1, 50000, true).charge());
        DeliveryQuote big = Pricing.deliveryQuote(DC, 200, 30000, 1, 0, false);
        assertEquals("Taurus", big.vehicle());
        assertEquals(2, big.trips());
        assertEquals(3, big.days());
    }

    @Test
    void splitsPerSupplierWithTaxDiscountAndCommission() {
        var lines = List.of(new Line("o1", "a", 400, List.of(), 20, 18, 50, 0.05), new Line("o2", "b", 1000, List.of(), 2, 5, 10, 0.1));
        Cart c = Pricing.price(lines, SUP, 10, true, coupon("percent", 10, 5000, 2500.0, null), false, NOW);
        assertEquals(2, c.groups().size());
        Group a = c.groups().get(0);
        eq("8000", a.subtotal());
        eq("800", a.discount());
        eq("1296", a.tax());
        eq("710", a.delivery().charge());
        eq("9206", a.total());
        eq("360", a.commission());
        Group b = c.groups().get(1);
        eq("200", b.discount());
        eq("90", b.tax());
        eq("512", b.delivery().charge()); // 300 + 200 + 2 + 10
        eq("11608", c.total());
    }

    @Test
    void supplierCouponAndCap() {
        var lines = List.of(new Line("o1", "a", 400, List.of(), 20, 18, 1, 0), new Line("o2", "b", 1000, List.of(), 2, 5, 1, 0));
        Cart c = Pricing.price(lines, SUP, 10, true, coupon("percent", 50, 0, 500.0, "b"), false, NOW);
        eq("0", c.groups().get(0).discount());
        eq("500", c.groups().get(1).discount());
        assertEquals(300, Pricing.couponDiscount(coupon("flat", 1000, 0, null, null), 300));
    }

    @Test
    void invalidCouponsAreRejected() {
        assertNotNull(Pricing.couponError(null, 100, NOW));
        assertNotNull(Pricing.couponError(coupon("flat", 10, 500, null, null), 100, NOW));
        assertNotNull(Pricing.couponError(new Coupon("C", "flat", 10, 0, null, NOW.minus(2, ChronoUnit.DAYS), true, 5, 0, null), 100, NOW));
        assertNull(Pricing.couponError(new Coupon("C", "flat", 10, 0, null, NOW.minus(2, ChronoUnit.HOURS), true, 5, 0, null), 100, NOW));
        assertNotNull(Pricing.couponError(new Coupon("C", "flat", 10, 0, null, NOW, true, 5, 5, null), 100, NOW));
        var lines = List.of(new Line("o1", "a", 400, List.of(), 1, 18, 1, 0));
        assertThrows(ApiException.class, () -> Pricing.price(lines, SUP, 10, true, null, false, NOW));
    }

    @Test
    void codRules() {
        assertNull(Pricing.codBlocker(List.of(SUP.get("a")), new BigDecimal("50000")));
        assertNotNull(Pricing.codBlocker(List.of(SUP.get("a")), new BigDecimal("50000.01")));
        assertNotNull(Pricing.codBlocker(List.of(SUP.get("b")), BigDecimal.TEN));
    }
}
