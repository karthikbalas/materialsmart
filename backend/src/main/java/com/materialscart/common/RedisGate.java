package com.materialscart.common;

import java.util.function.Function;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Component;

/** Wraps Redis calls with a short circuit breaker so an outage degrades gracefully. */
@Component
public class RedisGate {
    private static final Logger log = LoggerFactory.getLogger(RedisGate.class);
    private final StringRedisTemplate redis;
    private volatile long downUntil = 0;

    public RedisGate(StringRedisTemplate redis) { this.redis = redis; }

    public record Result<T>(boolean ok, T value) {}

    public <T> Result<T> call(Function<StringRedisTemplate, T> fn) {
        if (System.currentTimeMillis() < downUntil) return new Result<>(false, null);
        try {
            return new Result<>(true, fn.apply(redis));
        } catch (RuntimeException e) {
            downUntil = System.currentTimeMillis() + 15_000;
            log.warn("Redis unavailable, using fallback for 15s: {}", e.getMessage());
            return new Result<>(false, null);
        }
    }
}
