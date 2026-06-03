package com.ratelimiter.algorithm;

import com.ratelimiter.model.RateLimitResult;
import lombok.extern.slf4j.Slf4j;
import org.springframework.data.redis.core.RedisTemplate;
import org.springframework.data.redis.core.script.RedisScript;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

/**
 * Sliding window rate limiter using Redis sorted sets.
 *
 * Each request is stored as a timestamped entry in a sorted set.
 * A Lua script runs atomically to: prune old entries, add the new one,
 * count current entries, and return the result — all in one Redis round-trip.
 *
 * This avoids the boundary-burst problem of fixed windows and is safe
 * under concurrent load because Redis executes Lua scripts atomically.
 */
@Slf4j
@Component
public class SlidingWindowRateLimiter {

    /*
     * KEYS[1] = Redis key (rate_limit:{clientId}:{endpoint})
     * ARGV[1] = now (epoch ms)
     * ARGV[2] = window_start = now - windowMs
     * ARGV[3] = max_requests
     * ARGV[4] = window_ms (for PEXPIRE)
     * ARGV[5] = unique request id (score deduplication)
     *
     * Returns: {count, max_requests, reset_time_ms}
     */
    private static final String SLIDING_WINDOW_SCRIPT = """
            local key          = KEYS[1]
            local now          = tonumber(ARGV[1])
            local window_start = tonumber(ARGV[2])
            local max_requests = tonumber(ARGV[3])
            local window_ms    = tonumber(ARGV[4])
            local request_id   = ARGV[5]

            redis.call('ZREMRANGEBYSCORE', key, 0, window_start)
            redis.call('ZADD', key, now, request_id)
            local count = redis.call('ZCARD', key)
            redis.call('PEXPIRE', key, window_ms)

            local oldest      = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
            local reset_time  = (oldest and #oldest > 0)
                                and (tonumber(oldest[2]) + window_ms)
                                or  (now + window_ms)

            return {count, max_requests, reset_time}
            """;

    private final RedisTemplate<String, String> redisTemplate;
    private final RedisScript<List<Long>> script;

    public SlidingWindowRateLimiter(RedisTemplate<String, String> redisTemplate) {
        this.redisTemplate = redisTemplate;
        this.script = RedisScript.of(SLIDING_WINDOW_SCRIPT, (Class<List<Long>>) (Class<?>) List.class);
    }

    public RateLimitResult check(String redisKey, long windowMs, int maxRequests) {
        long now         = System.currentTimeMillis();
        long windowStart = now - windowMs;
        String requestId = UUID.randomUUID().toString();

        try {
            List<Long> result = redisTemplate.execute(
                    script,
                    List.of(redisKey),
                    String.valueOf(now),
                    String.valueOf(windowStart),
                    String.valueOf(maxRequests),
                    String.valueOf(windowMs),
                    requestId
            );

            if (result == null || result.size() < 3) {
                log.warn("Unexpected Redis response for key={}", redisKey);
                return failOpen(maxRequests);
            }

            long count    = result.get(0);
            long limit    = result.get(1);
            long resetAt  = result.get(2);

            return new RateLimitResult(
                    count <= limit,
                    (int) Math.max(0, limit - count),
                    (int) count,
                    (int) limit,
                    resetAt
            );
        } catch (Exception e) {
            // Fail-open: if Redis is unavailable, allow the request and log the outage
            log.error("Redis error during rate limit check for key={}: {}", redisKey, e.getMessage());
            return failOpen(maxRequests);
        }
    }

    private RateLimitResult failOpen(int limit) {
        return new RateLimitResult(true, limit, 0, limit, System.currentTimeMillis() + 60_000);
    }
}
