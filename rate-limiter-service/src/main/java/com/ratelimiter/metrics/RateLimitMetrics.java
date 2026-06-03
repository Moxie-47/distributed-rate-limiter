package com.ratelimiter.metrics;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.Timer;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

import java.util.concurrent.TimeUnit;

@Slf4j
@Component
public class RateLimitMetrics {

    private final MeterRegistry registry;

    public RateLimitMetrics(MeterRegistry registry) {
        this.registry = registry;
    }

    public void record(String clientId, String endpoint, boolean allowed, long durationMs) {
        String result = allowed ? "allowed" : "blocked";

        // ratelimit_requests_total{client_id, endpoint, result}
        Counter.builder("ratelimit.requests.total")
                .tag("client_id", clientId)
                .tag("endpoint", endpoint)
                .tag("result", result)
                .register(registry)
                .increment();

        // ratelimit_check_duration_seconds (histogram for p50/p95/p99)
        Timer.builder("ratelimit.check.duration")
                .tag("endpoint", endpoint)
                .register(registry)
                .record(durationMs, TimeUnit.MILLISECONDS);
    }
}
