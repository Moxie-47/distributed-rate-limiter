package com.ratelimiter.model;

import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@NoArgsConstructor
public class CheckRequest {
    private String endpoint;   // e.g. "GET:/products"
    private String tier;       // optional; defaults to "free"
}
