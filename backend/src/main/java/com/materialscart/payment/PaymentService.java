package com.materialscart.payment;

import com.fasterxml.jackson.databind.JsonNode;
import com.materialscart.common.ApiException;
import com.materialscart.common.Db;
import java.math.BigDecimal;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Payment and refund bookkeeping. Callers inside a transaction must hold the payment row lock. */
@Service
public class PaymentService {
    private static final Logger log = LoggerFactory.getLogger(PaymentService.class);
    private static final String OPEN = "('placed','accepted','packed','dispatched')";
    private final Db db;
    private final PaymentGateway gateway;
    private final ExecutorService refundWorker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "refund-worker");
        t.setDaemon(true);
        return t;
    });

    public PaymentService(Db db, PaymentGateway gateway) {
        this.db = db;
        this.gateway = gateway;
    }

    public Map<String, Object> lock(String paymentId) {
        return db.row("SELECT * FROM payments WHERE id = ? FOR UPDATE", paymentId);
    }

    /** Called after an order has moved to cancelled, rejected or returned. */
    public void onOrderClosed(String paymentId, String orderId, BigDecimal total, String actor) {
        Map<String, Object> p = lock(paymentId);
        String status = (String) p.get("status");
        boolean cod = "cod".equals(p.get("method"));
        if (status.equals("pending") || status.equals("failed")) {
            long live = db.count("SELECT count(*) FROM orders WHERE payment_id = ? AND status NOT IN ('cancelled','rejected','returned')", paymentId);
            if (live == 0) {
                db.update("UPDATE payments SET status = 'void', updated_by = ? WHERE id = ?", actor, paymentId);
            } else if (cod) {
                // Online amounts stay fixed because the gateway order is for the full amount; capture triggers a refund.
                db.update("UPDATE payments SET amount = amount - ?, updated_by = ? WHERE id = ?", total, actor, paymentId);
                settleCodIfDone(paymentId, actor);
            }
        } else if (status.equals("paid") || status.equals("partially_refunded")) {
            createRefund(p, orderId, total, actor);
        }
    }

    public void settleCodIfDone(String paymentId, String actor) {
        db.update("UPDATE payments SET status = 'paid', updated_by = ? WHERE id = ? AND method = 'cod' AND status = 'pending'"
                + " AND NOT EXISTS (SELECT 1 FROM orders WHERE payment_id = ? AND status IN " + OPEN + ")"
                + " AND EXISTS (SELECT 1 FROM orders WHERE payment_id = ? AND status IN ('delivered','return_requested','returned'))",
                actor, paymentId, paymentId, paymentId);
    }

    private void createRefund(Map<String, Object> p, String orderId, BigDecimal amount, String actor) {
        String paymentId = (String) p.get("id");
        String refundId = Db.id();
        int n = db.update("INSERT INTO refunds(id, payment_id, order_id, amount, status, created_by, updated_by) VALUES (?,?,?,?,'initiated',?,?) ON CONFLICT (order_id) DO NOTHING",
                refundId, paymentId, orderId, amount, actor, actor);
        if (n == 0) return;
        db.update("""
                UPDATE payments SET status = CASE WHEN (SELECT COALESCE(sum(amount),0) FROM refunds WHERE payment_id = ?) >= amount - 1
                THEN 'refunded' ELSE 'partially_refunded' END, updated_by = ? WHERE id = ?""", paymentId, actor, paymentId);
        String gwPayment = (String) p.get("gateway_payment_id");
        if (gateway.name().equals(p.get("gateway")) && gwPayment != null && gateway.configured()) {
            Runnable job = () -> refundWorker.submit(() -> submitRefund(refundId, gwPayment, amount));
            if (TransactionSynchronizationManager.isSynchronizationActive()) {
                TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                    @Override public void afterCommit() { job.run(); }
                });
            } else job.run();
        }
    }

    private void submitRefund(String refundId, String gwPayment, BigDecimal amount) {
        try {
            // Claim first so a refund is never submitted twice. On failure it stays 'initiated' for manual handling.
            if (db.update("UPDATE refunds SET status = 'processing' WHERE id = ? AND status = 'initiated'", refundId) == 0) return;
            var r = gateway.refund(gwPayment, amount, refundId);
            db.update("UPDATE refunds SET gateway_refund_id = ?, status = ? WHERE id = ?",
                    r.id(), "processed".equals(r.status()) ? "completed" : "processing", refundId);
        } catch (RuntimeException e) {
            log.error("Automatic refund {} failed and needs manual review: {}", refundId, e.getMessage());
            db.update("UPDATE refunds SET status = 'initiated' WHERE id = ? AND gateway_refund_id IS NULL", refundId);
        }
    }

    private void markPaid(Map<String, Object> p, String gwPaymentId, String actor) {
        String id = (String) p.get("id");
        String status = (String) p.get("status");
        if (!status.equals("pending") && !status.equals("failed") && !status.equals("void")) return; // idempotent
        db.update("UPDATE payments SET status = 'paid', gateway_payment_id = ?, updated_by = ? WHERE id = ?", gwPaymentId, actor, id);
        db.audit(actor, "system", "payment.paid", "payments", id, Map.of("gatewayPaymentId", gwPaymentId));
        Map<String, Object> fresh = lock(id);
        for (var o : db.rows("SELECT id, total FROM orders WHERE payment_id = ? AND status IN ('cancelled','rejected','returned')", id))
            createRefund(fresh, (String) o.get("id"), (BigDecimal) o.get("total"), actor);
    }

    @Transactional
    public String verifyClient(String userId, String orderId, String paymentId, String signature) {
        if (!gateway.configured()) throw ApiException.unavailable("PAYMENT_GATEWAY_UNAVAILABLE", "Online payments are not available right now.");
        Map<String, Object> p = db.row("SELECT * FROM payments WHERE reference = ? AND gateway = ? AND user_id = ? FOR UPDATE", orderId, gateway.name(), userId);
        if (p == null) throw ApiException.notFound("Payment not found");
        if (!gateway.verifyPaymentSignature(orderId, paymentId, signature))
            throw new ApiException(400, "INVALID_SIGNATURE", "Payment signature verification failed");
        markPaid(p, paymentId, userId);
        return (String) p.get("id");
    }

    @Transactional
    public void handleWebhook(byte[] body, String signature) {
        if (!gateway.webhookConfigured()) throw ApiException.unavailable("PAYMENT_GATEWAY_UNAVAILABLE", "Webhook is not configured.");
        if (!gateway.verifyWebhookSignature(body, signature)) throw new ApiException(400, "INVALID_SIGNATURE", "Invalid webhook signature");
        JsonNode root;
        try { root = db.parse(new String(body, java.nio.charset.StandardCharsets.UTF_8)); }
        catch (RuntimeException e) { throw ApiException.badRequest("Malformed webhook"); }
        String event = root.path("event").asText();
        JsonNode pay = root.path("payload").path("payment").path("entity");
        JsonNode refund = root.path("payload").path("refund").path("entity");
        String orderId = pay.path("order_id").asText("");
        switch (event) {
            case "payment.captured", "order.paid" -> {
                Map<String, Object> p = db.row("SELECT * FROM payments WHERE reference = ? AND gateway = ? FOR UPDATE", orderId, gateway.name());
                if (p == null) { log.warn("Webhook for unknown order {}", orderId); return; }
                long expected = RazorpayGateway.toPaise((BigDecimal) p.get("amount"));
                if (pay.path("amount").asLong(-1) != expected || !"INR".equals(pay.path("currency").asText("INR"))) {
                    log.error("Amount mismatch on payment {}", p.get("id"));
                    db.audit(null, "system", "payment.amount_mismatch", "payments", (String) p.get("id"), Map.of("received", pay.path("amount").asLong(-1)));
                    return;
                }
                markPaid(p, pay.path("id").asText(), "razorpay-webhook");
            }
            case "payment.failed" -> db.update("UPDATE payments SET status = 'failed', updated_by = 'razorpay-webhook' WHERE reference = ? AND gateway = ? AND status = 'pending'",
                    orderId, gateway.name());
            case "refund.processed" -> db.update("UPDATE refunds SET status = 'completed', gateway_refund_id = ?, updated_by = 'razorpay-webhook' WHERE gateway_refund_id = ? OR id = ?",
                    refund.path("id").asText(), refund.path("id").asText(), refund.path("receipt").asText(""));
            case "refund.failed" -> db.update("UPDATE refunds SET status = 'initiated', updated_by = 'razorpay-webhook' WHERE gateway_refund_id = ? AND status = 'processing'",
                    refund.path("id").asText());
            default -> log.debug("Ignoring webhook event {}", event);
        }
    }
}
