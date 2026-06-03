package com.ratelimiter.service;

import com.ratelimiter.algorithm.SlidingWindowRateLimiter;
import com.ratelimiter.metrics.RateLimitMetrics;
import com.ratelimiter.model.RateLimitResult;
import com.ratelimiter.model.RateLimitRule;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@Slf4j
@Service
@RequiredArgsConstructor
public class RateLimitService {

    private final SlidingWindowRateLimiter rateLimiter;
    private final RateLimitMetrics metrics;

    // Rules are stored in memory; keyed by "tier:endpoint" or "tier:*"
    private final Map<String, RateLimitRule> rules = new ConcurrentHashMap<>();

    // Default rules seeded at startup
    {
        rules.put("free:*",      new RateLimitRule("*", 10,   60_000, "free"));
        rules.put("standard:*",  new RateLimitRule("*", 100,  60_000, "standard"));
        rules.put("premium:*",   new RateLimitRule("*", 1000, 60_000, "premium"));
    }

    public RateLimitResult check(String clientId, String endpoint, String tier) {
        RateLimitRule rule = resolveRule(tier, endpoint);
        String redisKey    = "rate_limit:" + clientId + ":" + endpoint;

        long startMs       = System.currentTimeMillis();
        RateLimitResult result = rateLimiter.check(redisKey, rule.getWindowMs(), rule.getMaxRequests());
        long durationMs    = System.currentTimeMillis() - startMs;

        metrics.record(clientId, endpoint, result.isAllowed(), durationMs);
        log.debug("clientId={} endpoint={} allowed={} remaining={}", clientId, endpoint, result.isAllowed(), result.getRemaining());

        return result;
    }

    public void upsertRule(RateLimitRule rule) {
        String key = rule.getTier() + ":" + rule.getEndpoint();
        rules.put(key, rule);
        log.info("Rule upserted: {}", key);
    }

    public List<RateLimitRule> listRules() {
        return new ArrayList<>(rules.values());
    }

    /**
     * Precedence: specific endpoint rule wins over wildcard.
     */
    private RateLimitRule resolveRule(String tier, String endpoint) {
        String specificKey = tier + ":" + endpoint;
        if (rules.containsKey(specificKey)) return rules.get(specificKey);

        String wildcardKey = tier + ":*";
        if (rules.containsKey(wildcardKey)) return rules.get(wildcardKey);

        // Fallback: very conservative default
        return new RateLimitRule("*", 5, 60_000, tier);
    }
}
