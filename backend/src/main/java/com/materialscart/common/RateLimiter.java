package com.materialscart.common;

import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.data.redis.core.script.DefaultRedisScript;
import org.springframework.stereotype.Component;

/** Fixed-window rate limiter backed by Redis, falling back to process memory. */
@Component
public class RateLimiter {
    private static final DefaultRedisScript<Long> SCRIPT = new DefaultRedisScript<>(
            "local c = redis.call('INCR', KEYS[1]) if c == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end return c", Long.class);

    private record Window(long expiresAt, long count) {}

    private final RedisGate redis;
    private final Map<String, Window> memory = new ConcurrentHashMap<>();

    public RateLimiter(RedisGate redis) { this.redis = redis; }

    public boolean allow(String bucket, String key, int limit, int windowSeconds) {
        long now = System.currentTimeMillis() / 1000;
        String k = "rl:" + bucket + ":" + key + ":" + (now / windowSeconds);
        RedisGate.Result<Long> r = redis.call(t -> t.execute(SCRIPT, List.of(k), String.valueOf(windowSeconds + 1)));
        long count;
        if (r.ok() && r.value() != null) {
            count = r.value();
        } else {
            if (memory.size() > 50_000) memory.entrySet().removeIf(e -> e.getValue().expiresAt() < now);
            if (memory.size() > 100_000) memory.clear();
            count = memory.merge(k, new Window(now + windowSeconds, 1), (a, b) -> new Window(a.expiresAt(), a.count() + 1)).count();
        }
        return count <= limit;
    }

    public void check(String bucket, String key, int limit, int windowSeconds) {
        if (!allow(bucket, key, limit, windowSeconds))
            throw new ApiException(429, "RATE_LIMITED", "Too many requests. Please try again later.");
    }
}
