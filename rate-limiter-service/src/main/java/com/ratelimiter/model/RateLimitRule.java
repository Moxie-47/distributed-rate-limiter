package com.ratelimiter.model;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class RateLimitRule {
    private String endpoint;     // e.g. "POST:/orders" or "*" for all
    private int maxRequests;     // e.g. 10
    private long windowMs;       // e.g. 60000 (1 minute)
    private String tier;         // "free" | "standard" | "premium"
}
