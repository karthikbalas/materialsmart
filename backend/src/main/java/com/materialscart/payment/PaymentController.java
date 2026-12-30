package com.materialscart.payment;

import com.fasterxml.jackson.databind.JsonNode;
import com.materialscart.data.Views;
import com.materialscart.security.Caller;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.Map;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/v1/payments")
@Tag(name = "Payments")
public class PaymentController {
    private final PaymentService service;
    private final PaymentGateway gateway;
    private final Views views;

    public PaymentController(PaymentService service, PaymentGateway gateway, Views views) {
        this.service = service; this.gateway = gateway; this.views = views;
    }

    public record VerifyRequest(@NotBlank @Size(max = 100) String razorpayOrderId,
                                @NotBlank @Size(max = 100) String razorpayPaymentId,
                                @NotBlank @Size(max = 200) String razorpaySignature) {}

    @GetMapping("/config")
    public Map<String, Object> config() {
        return Map.of("gateway", gateway.name(), "enabled", gateway.configured(), "keyId", gateway.configured() ? gateway.publicKey() : "");
    }

    @PostMapping("/razorpay/verify")
    public JsonNode verify(@Valid @RequestBody VerifyRequest r) {
        return views.get("payments", service.verifyClient(Caller.require().id(), r.razorpayOrderId(), r.razorpayPaymentId(), r.razorpaySignature()));
    }

    @PostMapping("/razorpay/webhook")
    public Map<String, Object> webhook(@RequestBody byte[] body, @RequestHeader(value = "X-Razorpay-Signature", required = false) String signature) {
        service.handleWebhook(body, signature);
        return Map.of("received", true);
    }
}
