package com.materialscart.payment;

import com.fasterxml.jackson.databind.JsonNode;
import com.materialscart.common.ApiException;
import com.materialscart.common.Http;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

@Component
public class RazorpayGateway implements PaymentGateway {
    private static final Logger log = LoggerFactory.getLogger(RazorpayGateway.class);
    private final String keyId, keySecret, webhookSecret;
    private final RestClient http;

    public RazorpayGateway(@Value("${app.razorpay.key-id:}") String keyId,
                           @Value("${app.razorpay.key-secret:}") String keySecret,
                           @Value("${app.razorpay.webhook-secret:}") String webhookSecret,
                           @Value("${app.razorpay.base-url:https://api.razorpay.com/v1}") String baseUrl) {
        this.keyId = keyId; this.keySecret = keySecret; this.webhookSecret = webhookSecret;
        this.http = Http.client(baseUrl, 15);
    }

    public static long toPaise(BigDecimal amount) {
        return amount.setScale(2, RoundingMode.HALF_UP).movePointRight(2).longValueExact();
    }

    @Override public String name() { return "razorpay"; }
    @Override public boolean configured() { return !keyId.isBlank() && !keySecret.isBlank(); }
    @Override public boolean webhookConfigured() { return !webhookSecret.isBlank(); }
    @Override public String publicKey() { return keyId; }

    private JsonNode post(String path, Object body) {
        if (!configured()) throw ApiException.unavailable("PAYMENT_GATEWAY_UNAVAILABLE", "Online payments are not available right now.");
        try {
            JsonNode r = http.post().uri(path).headers(h -> h.setBasicAuth(keyId, keySecret))
                    .contentType(MediaType.APPLICATION_JSON).body(body).retrieve().body(JsonNode.class);
            if (r == null || r.path("id").asText().isEmpty()) throw new IllegalStateException("Empty gateway response");
            return r;
        } catch (RuntimeException e) {
            log.error("Razorpay call {} failed: {}", path, e.getMessage());
            throw new ApiException(502, "PAYMENT_GATEWAY_ERROR", "The payment gateway could not process the request.");
        }
    }

    @Override
    public GatewayOrder createOrder(BigDecimal amount, String receipt) {
        long paise = toPaise(amount);
        JsonNode r = post("/orders", Map.of("amount", paise, "currency", "INR", "receipt", receipt.length() > 40 ? receipt.substring(0, 40) : receipt));
        if (r.path("amount").asLong(-1) != paise) throw new ApiException(502, "PAYMENT_GATEWAY_ERROR", "Gateway amount mismatch.");
        return new GatewayOrder(r.path("id").asText(), paise, "INR");
    }

    @Override
    public GatewayRefund refund(String gatewayPaymentId, BigDecimal amount, String receipt) {
        JsonNode r = post("/payments/" + gatewayPaymentId + "/refund", Map.of("amount", toPaise(amount), "receipt", receipt));
        return new GatewayRefund(r.path("id").asText(), r.path("status").asText());
    }

    @Override
    public boolean verifyPaymentSignature(String orderId, String paymentId, String signature) {
        return Hmac.verify(keySecret, (orderId + "|" + paymentId).getBytes(StandardCharsets.UTF_8), signature);
    }

    @Override
    public boolean verifyWebhookSignature(byte[] body, String signature) {
        return Hmac.verify(webhookSecret, body, signature);
    }
}
