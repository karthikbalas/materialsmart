package com.materialscart.order;

import com.fasterxml.jackson.databind.JsonNode;
import com.materialscart.security.Caller;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1")
@Tag(name = "Orders")
public class OrderController {

    public record Item(@NotBlank @Size(max = 64) String offerId,
                       @NotNull @DecimalMin("0.001") @DecimalMax("10000000") @Digits(integer = 8, fraction = 3) BigDecimal qty) {}

    public record CheckoutRequest(@NotEmpty @Size(max = 100) List<@NotNull @Valid Item> items,
                                  @Size(max = 40) String couponCode,
                                  @NotBlank @Size(max = 64) String addressId,
                                  @NotNull @Pattern(regexp = "standard|express") String deliverySpeed,
                                  @Size(max = 40) String scheduledDate,
                                  @NotNull @Pattern(regexp = "upi|card|netbanking|cod") String method) {}

    public record ActionRequest(@NotNull @Pattern(regexp = "accept|reject|advance|cancel|return|resolve_request") String type,
                                @Size(max = 500) String reason, @Size(max = 32) String status, Boolean approve) {}

    public record Proof(@Size(max = 120) String receivedBy, @Size(max = 1000) String note, @Size(max = 1000) String photo, String at) {}

    public record DeliveryRequest(@Pattern(regexp = "Tata Ace|Mini truck|LCV|Lorry|Taurus") String vehicleType,
                                  @Size(max = 32) String vehicleNumber, @Size(max = 120) String driverName,
                                  @Size(max = 20) String driverPhone, @Size(max = 40) String scheduledDate,
                                  @Pattern(regexp = "scheduled|assigned|in_transit|delivered|failed|cancelled") String status,
                                  @Valid Proof proof) {}

    private final OrderService service;
    private final int expiryMinutes;

    public OrderController(OrderService service, @Value("${app.unpaid-order-expiry-minutes:60}") int expiryMinutes) {
        this.service = service;
        this.expiryMinutes = expiryMinutes;
    }

    @PostMapping("/checkout")
    public Map<String, Object> checkout(@Valid @RequestBody CheckoutRequest r) { return service.checkout(Caller.require(), r); }

    @PostMapping("/orders/{id}/actions")
    public JsonNode act(@PathVariable String id, @Valid @RequestBody ActionRequest r) { return service.act(Caller.require(), id, r); }

    @PatchMapping("/deliveries/{id}/status")
    public JsonNode delivery(@PathVariable String id, @Valid @RequestBody DeliveryRequest r) { return service.updateDelivery(Caller.require(), id, r); }

    @Scheduled(fixedDelay = 300_000, initialDelay = 120_000)
    public void expireUnpaid() {
        if (expiryMinutes > 0) service.expireUnpaid(expiryMinutes);
    }
}
