package com.materialscart.common;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Duration;
import java.util.HexFormat;
import java.util.function.Supplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** Redis cache for catalogue responses. Invalidation bumps a generation counter. */
@Component
public class CatalogCache {
    private static final String GEN = "catalog:gen";
    private final RedisGate redis;
    private final ObjectMapper mapper;
    private final Duration ttl;

    public CatalogCache(RedisGate redis, ObjectMapper mapper, @Value("${app.cache.ttl-seconds}") long ttl) {
        this.redis = redis;
        this.mapper = mapper;
        this.ttl = Duration.ofSeconds(ttl);
    }

    public JsonNode get(String key, Supplier<JsonNode> loader) {
        RedisGate.Result<String> gen = redis.call(t -> t.opsForValue().get(GEN));
        if (!gen.ok()) return loader.get();
        String k = "catalog:" + (gen.value() == null ? "0" : gen.value()) + ":" + hash(key);
        RedisGate.Result<String> hit = redis.call(t -> t.opsForValue().get(k));
        if (hit.ok() && hit.value() != null) {
            try { return mapper.readTree(hit.value()); } catch (Exception ignored) { }
        }
        JsonNode v = loader.get();
        String s = v.toString();
        redis.call(t -> { t.opsForValue().set(k, s, ttl); return true; });
        return v;
    }

    public void invalidate() {
        Runnable bump = () -> redis.call(t -> t.opsForValue().increment(GEN));
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override public void afterCommit() { bump.run(); }
            });
        } else bump.run();
    }

    private static String hash(String s) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception e) { throw new IllegalStateException(e); }
    }
}
