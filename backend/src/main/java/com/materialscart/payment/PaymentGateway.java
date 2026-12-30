package com.materialscart.payment;

import java.math.BigDecimal;

public interface PaymentGateway {
    record GatewayOrder(String id, long amountMinor, String currency) {}
    record GatewayRefund(String id, String status) {}

    String name();
    boolean configured();
    String publicKey();
    GatewayOrder createOrder(BigDecimal amount, String receipt);
    GatewayRefund refund(String gatewayPaymentId, BigDecimal amount, String receipt);
    /** Verifies the signature returned to the client after checkout. */
    boolean verifyPaymentSignature(String gatewayOrderId, String gatewayPaymentId, String signature);
    boolean webhookConfigured();
    boolean verifyWebhookSignature(byte[] body, String signature);
}
