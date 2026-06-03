package com.ratelimiter.model;

import lombok.AllArgsConstructor;
import lombok.Getter;

@Getter
@AllArgsConstructor
public class RateLimitResult {
    private final boolean allowed;
    private final int remaining;
    private final int count;
    private final int limit;
    private final long resetAtMs;

    public long retryAfterMs() {
        return allowed ? 0 : Math.max(0, resetAtMs - System.currentTimeMillis());
    }
}
