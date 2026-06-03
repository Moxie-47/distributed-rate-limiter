package com.ratelimiter.model;

import lombok.Builder;
import lombok.Data;

@Data
@Builder
public class CheckResponse {
    private boolean allowed;
    private int remaining;
    private int limit;
    private long resetAtMs;
    private long retryAfterMs;
    private String clientId;
    private String endpoint;

    public static CheckResponse from(String clientId, String endpoint, RateLimitResult result) {
        return CheckResponse.builder()
                .allowed(result.isAllowed())
                .remaining(result.getRemaining())
                .limit(result.getLimit())
                .resetAtMs(result.getResetAtMs())
                .retryAfterMs(result.retryAfterMs())
                .clientId(clientId)
                .endpoint(endpoint)
                .build();
    }
}
