package com.materialscart.common;

import static org.junit.jupiter.api.Assertions.*;

import com.materialscart.assistant.Estimator;
import com.materialscart.catalog.Catalog;
import com.materialscart.upload.UploadController;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.springframework.data.redis.core.StringRedisTemplate;

class SupportTest {
    @Test
    void rateLimiterFallsBackToMemory() {
        RedisGate down = new RedisGate(null) {
            @Override public <T> Result<T> call(Function<StringRedisTemplate, T> fn) { return new Result<>(false, null); }
        };
        RateLimiter rl = new RateLimiter(down);
        assertTrue(rl.allow("b", "k", 2, 86400));
        assertTrue(rl.allow("b", "k", 2, 86400));
        assertFalse(rl.allow("b", "k", 2, 86400));
        assertTrue(rl.allow("b", "other", 2, 86400));
    }

    @Test
    void uploadMagicBytes() {
        assertEquals("png", UploadController.detect(new byte[]{(byte) 0x89, 'P', 'N', 'G', 13, 10, 26, 10}));
        assertEquals("jpg", UploadController.detect(new byte[]{(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0}));
        assertEquals("webp", UploadController.detect("RIFF0000WEBPVP8 ".getBytes(StandardCharsets.US_ASCII)));
        assertEquals("pdf", UploadController.detect("%PDF-1.7".getBytes(StandardCharsets.US_ASCII)));
        assertNull(UploadController.detect("<svg onload=alert(1)>".getBytes(StandardCharsets.US_ASCII)));
    }

    @Test
    void validationHelpers() {
        assertEquals("9876543210", In.normalizePhone("+91 98765-43210"));
        assertThrows(ApiException.class, () -> In.normalizePhone("12345"));
        assertThrows(ApiException.class, () -> In.checkUrl("image", "javascript:alert(1)"));
        assertThrows(ApiException.class, () -> In.checkUrl("image", "//evil.example/x.png"));
        assertEquals("/images/a.jpg", In.checkUrl("image", "/images/a.jpg"));
    }

    @Test
    void queryParsingAndEstimates() {
        var p = Catalog.parse("cheap cement under 1,200");
        assertEquals(List.of("cement"), p.terms());
        assertEquals(1200.0, p.maxPrice());
        assertEquals("price_asc", p.sort());
        assertEquals(List.of("tmt"), Catalog.parse("sariya").terms());
        assertEquals(330, Estimator.house(1500, 1, "all").get(0).qty());
        assertEquals(5, Estimator.house(1500, 2, "structure").size());
    }
}
