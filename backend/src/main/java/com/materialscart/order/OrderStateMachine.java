package com.materialscart.order;

import com.materialscart.common.ApiException;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Pure transition rules for orders and deliveries. */
public final class OrderStateMachine {
    private OrderStateMachine() {}

    public enum Actor { BUYER, SELLER, STAFF }

    public static final List<String> FLOW = List.of("placed", "accepted", "packed", "dispatched", "delivered");
    public static final int RETURN_WINDOW_DAYS = 7;
    public static final Set<String> CLOSED = Set.of("cancelled", "rejected", "returned");

    private static final Map<String, Set<String>> ORDER = Map.of(
            "placed", Set.of("accepted", "rejected", "cancelled"),
            "accepted", Set.of("packed", "cancelled"),
            "packed", Set.of("dispatched", "cancelled"),
            "dispatched", Set.of("delivered"),
            "delivered", Set.of("return_requested"),
            "return_requested", Set.of("returned", "delivered"));

    private static final Map<String, Set<String>> DELIVERY = Map.of(
            "scheduled", Set.of("assigned", "in_transit", "cancelled"),
            "assigned", Set.of("scheduled", "in_transit", "cancelled"),
            "in_transit", Set.of("delivered", "failed"),
            "failed", Set.of("in_transit", "assigned", "scheduled"));

    public record State(String status, String requestStatus, Instant deliveredAt) {}

    public record Transition(String to, String note, String requestType, String requestStatus, boolean restock) {}

    public static boolean allowed(String from, String to) { return ORDER.getOrDefault(from, Set.of()).contains(to); }

    public static String next(String s) {
        int i = FLOW.indexOf(s);
        return i >= 0 && i < FLOW.size() - 1 ? FLOW.get(i + 1) : null;
    }

    public static boolean canCancel(String s) { return allowed(s, "cancelled"); }

    public static boolean canReturn(State s, Instant now) {
        return "delivered".equals(s.status()) && !"declined".equals(s.requestStatus()) && s.deliveredAt() != null
                && Duration.between(s.deliveredAt(), now).compareTo(Duration.ofDays(RETURN_WINDOW_DAYS)) <= 0;
    }

    private static ApiException bad(String m) { return ApiException.conflict("INVALID_TRANSITION", m); }

    private static void seller(Actor a) {
        if (a == Actor.BUYER) throw ApiException.forbidden("You cannot perform this action.");
    }

    private static Transition move(State s, String to, String note, String reqType, String reqStatus) {
        if (!allowed(s.status(), to)) throw bad("Cannot move order from " + s.status() + " to " + to + ".");
        return new Transition(to, note, reqType, reqStatus, CLOSED.contains(to));
    }

    public static Transition apply(State s, String type, String target, String reason, Boolean approve, Actor actor, Instant now) {
        switch (type) {
            case "accept":
                seller(actor);
                if (!"placed".equals(s.status())) throw bad("Only new orders can be accepted.");
                return move(s, "accepted", null, null, null);
            case "reject":
                seller(actor);
                if (!"placed".equals(s.status())) throw bad("Only new orders can be rejected.");
                return move(s, "rejected", reason, null, null);
            case "advance":
                seller(actor);
                if (target == null || !target.equals(next(s.status())) || "accepted".equals(target))
                    throw bad("Cannot move order from " + s.status() + " to " + target + ".");
                if ("delivered".equals(target)) throw bad("Record proof of delivery to complete this order.");
                return move(s, target, null, null, null);
            case "cancel":
                if (actor == Actor.SELLER) throw ApiException.forbidden("Suppliers cannot cancel orders. Reject a new order or contact support.");
                if (!canCancel(s.status())) throw bad("This order can no longer be cancelled.");
                return move(s, "cancelled", reason, "cancel", "approved");
            case "return":
                if (actor == Actor.SELLER) throw ApiException.forbidden("Only the buyer or staff can request a return.");
                if (!canReturn(s, now)) throw bad("This order is not eligible for return.");
                return move(s, "return_requested", reason, "return", "open");
            case "resolve_request":
                seller(actor);
                if (approve == null) throw ApiException.invalid("approve is required");
                if (!"return_requested".equals(s.status())) throw bad("No open return request.");
                return approve ? move(s, "returned", null, "return", "approved")
                        : move(s, "delivered", "Return request declined", "return", "declined");
            default:
                throw ApiException.invalid("Unknown order action");
        }
    }

    public static void checkDelivery(String from, String to) {
        if ("delivered".equals(from) || "cancelled".equals(from)) throw bad("This delivery is closed.");
        if (to == null || to.equals(from)) return;
        if (!DELIVERY.getOrDefault(from, Set.of()).contains(to)) {
            if ("delivered".equals(to)) throw bad("Dispatch the delivery first.");
            throw bad("Cannot move delivery from " + from + " to " + to + ".");
        }
    }

    /** Order statuses to step through so the order matches a new delivery status. */
    public static List<String> orderStepsForDelivery(String orderStatus, String deliveryStatus) {
        return switch (deliveryStatus) {
            case "in_transit" -> switch (orderStatus) {
                case "placed" -> throw bad("Accept the order before dispatching.");
                case "accepted" -> List.of("packed", "dispatched");
                case "packed" -> List.of("dispatched");
                case "dispatched" -> List.of();
                default -> throw bad("This order cannot be dispatched.");
            };
            case "delivered" -> {
                if (!"dispatched".equals(orderStatus)) throw bad("Dispatch the delivery first.");
                yield List.of("delivered");
            }
            case "cancelled" -> {
                if (!canCancel(orderStatus)) throw bad("This order can no longer be cancelled.");
                yield List.of("cancelled");
            }
            default -> List.of();
        };
    }
}
