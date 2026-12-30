package com.materialscart.order;

import static com.materialscart.order.OrderStateMachine.Actor.*;
import static org.junit.jupiter.api.Assertions.*;

import com.materialscart.common.ApiException;
import com.materialscart.order.OrderStateMachine.State;
import com.materialscart.order.OrderStateMachine.Transition;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import org.junit.jupiter.api.Test;

class OrderStateMachineTest {
    static final Instant NOW = Instant.parse("2026-12-10T00:00:00Z");

    static Transition go(String from, String type, String target, OrderStateMachine.Actor a) {
        return OrderStateMachine.apply(new State(from, null, NOW.minus(1, ChronoUnit.DAYS)), type, target, "why", true, a, NOW);
    }

    static int status(Runnable r) { return assertThrows(ApiException.class, r::run).status(); }

    @Test
    void happyPath() {
        assertEquals("accepted", go("placed", "accept", null, SELLER).to());
        assertEquals("packed", go("accepted", "advance", "packed", SELLER).to());
        assertEquals("dispatched", go("packed", "advance", "dispatched", STAFF).to());
        assertEquals(409, status(() -> go("dispatched", "advance", "delivered", SELLER)));
        assertEquals(List.of("delivered"), OrderStateMachine.orderStepsForDelivery("dispatched", "delivered"));
    }

    @Test
    void illegalTransitions() {
        assertEquals(409, status(() -> go("accepted", "accept", null, SELLER)));
        assertEquals(409, status(() -> go("placed", "advance", "accepted", SELLER)));
        assertEquals(409, status(() -> go("accepted", "advance", "dispatched", SELLER)));
        assertEquals(409, status(() -> go("dispatched", "cancel", null, BUYER)));
        assertEquals(409, status(() -> go("cancelled", "cancel", null, BUYER)));
        assertEquals(409, status(() -> go("delivered", "resolve_request", null, SELLER)));
        assertFalse(OrderStateMachine.allowed("returned", "placed"));
    }

    @Test
    void roleRestrictions() {
        assertEquals(403, status(() -> go("placed", "accept", null, BUYER)));
        assertEquals(403, status(() -> go("placed", "reject", null, BUYER)));
        assertEquals(403, status(() -> go("return_requested", "resolve_request", null, BUYER)));
        assertEquals(403, status(() -> go("placed", "cancel", null, SELLER)));
    }

    @Test
    void closingTransitionsRestock() {
        assertTrue(go("placed", "reject", null, SELLER).restock());
        Transition c = go("packed", "cancel", null, BUYER);
        assertTrue(c.restock());
        assertEquals("approved", c.requestStatus());
        assertFalse(go("delivered", "return", null, BUYER).restock());
        assertTrue(go("return_requested", "resolve_request", null, SELLER).restock());
        Transition d = OrderStateMachine.apply(new State("return_requested", "open", NOW), "resolve_request", null, null, false, SELLER, NOW);
        assertEquals("delivered", d.to());
        assertFalse(d.restock());
    }

    @Test
    void returnWindow() {
        assertTrue(OrderStateMachine.canReturn(new State("delivered", null, NOW.minus(7, ChronoUnit.DAYS)), NOW));
        assertFalse(OrderStateMachine.canReturn(new State("delivered", null, NOW.minus(8, ChronoUnit.DAYS)), NOW));
        assertFalse(OrderStateMachine.canReturn(new State("delivered", "declined", NOW), NOW));
        assertFalse(OrderStateMachine.canReturn(new State("dispatched", null, null), NOW));
    }

    @Test
    void deliverySync() {
        assertEquals(List.of("packed", "dispatched"), OrderStateMachine.orderStepsForDelivery("accepted", "in_transit"));
        assertEquals(List.of(), OrderStateMachine.orderStepsForDelivery("dispatched", "in_transit"));
        assertEquals(409, status(() -> OrderStateMachine.orderStepsForDelivery("placed", "in_transit")));
        assertEquals(409, status(() -> OrderStateMachine.checkDelivery("scheduled", "delivered")));
        assertEquals(409, status(() -> OrderStateMachine.checkDelivery("delivered", null)));
        assertDoesNotThrow(() -> OrderStateMachine.checkDelivery("failed", "in_transit"));
    }
}
