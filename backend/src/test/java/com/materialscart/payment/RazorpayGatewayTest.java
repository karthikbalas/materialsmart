package com.materialscart.payment;

import static org.junit.jupiter.api.Assertions.*;

import com.materialscart.common.ApiException;
import com.sun.net.httpserver.HttpServer;
import java.math.BigDecimal;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.Test;

class RazorpayGatewayTest {
    static byte[] b(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    @Test
    void hmacMatchesKnownVector() {
        assertEquals("f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
                Hmac.sha256Hex("key", b("The quick brown fox jumps over the lazy dog")));
    }

    @Test
    void verifiesSignatures() {
        var g = new RazorpayGateway("rzp_test", "secret", "whsec", "http://localhost:1");
        String sig = Hmac.sha256Hex("secret", b("order_1|pay_1"));
        assertTrue(g.verifyPaymentSignature("order_1", "pay_1", sig));
        assertFalse(g.verifyPaymentSignature("order_1", "pay_2", sig));
        assertFalse(g.verifyPaymentSignature("order_1", "pay_1", null));
        byte[] body = b("{\"event\":\"payment.captured\"}");
        String w = Hmac.sha256Hex("whsec", body);
        assertTrue(g.verifyWebhookSignature(body, w));
        assertFalse(g.verifyWebhookSignature(b("{}"), w));
        assertFalse(g.verifyWebhookSignature(body, Hmac.sha256Hex("secret", body)));
    }

    @Test
    void unconfiguredGatewayFailsClosed() {
        var g = new RazorpayGateway("", "", "", "http://localhost:1");
        assertFalse(g.configured());
        assertFalse(g.verifyWebhookSignature(b("{}"), ""));
        assertFalse(g.verifyPaymentSignature("o", "p", ""));
        assertEquals(503, assertThrows(ApiException.class, () -> g.createOrder(BigDecimal.TEN, "r")).status());
    }

    @Test
    void createsOrderOverRest() throws Exception {
        AtomicReference<String> seen = new AtomicReference<>();
        HttpServer s = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        s.createContext("/orders", ex -> {
            seen.set(ex.getRequestHeaders().getFirst("Authorization") + " " + new String(ex.getRequestBody().readAllBytes()));
            byte[] out = b("{\"id\":\"order_abc\",\"amount\":123450,\"currency\":\"INR\"}");
            ex.getResponseHeaders().add("Content-Type", "application/json");
            ex.sendResponseHeaders(200, out.length);
            ex.getResponseBody().write(out);
            ex.close();
        });
        s.start();
        try {
            var g = new RazorpayGateway("rzp_test", "secret", "w", "http://127.0.0.1:" + s.getAddress().getPort());
            var o = g.createOrder(new BigDecimal("1234.50"), "chk_1");
            assertEquals("order_abc", o.id());
            assertTrue(seen.get().startsWith("Basic "));
            assertTrue(seen.get().contains("123450"));
            assertEquals(502, assertThrows(ApiException.class, () -> g.createOrder(BigDecimal.TEN, "chk_2")).status());
        } finally { s.stop(0); }
    }
}
