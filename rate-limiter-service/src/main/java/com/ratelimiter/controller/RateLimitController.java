package com.ratelimiter.controller;

import com.ratelimiter.model.CheckRequest;
import com.ratelimiter.model.CheckResponse;
import com.ratelimiter.model.RateLimitResult;
import com.ratelimiter.model.RateLimitRule;
import com.ratelimiter.service.RateLimitService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/v1/ratelimit")
@RequiredArgsConstructor
public class RateLimitController {

    private final RateLimitService rateLimitService;

    /**
     * Main endpoint: check whether a request should be allowed.
     * The caller's clientId and tier are extracted from the JWT by JwtAuthFilter.
     */
    @PostMapping("/check")
    public ResponseEntity<CheckResponse> check(@RequestBody CheckRequest body,
                                               HttpServletRequest request) {
        String clientId = (String) request.getAttribute("clientId");
        String tier     = (String) request.getAttribute("tier");
        String endpoint = body.getEndpoint() != null ? body.getEndpoint() : "*";

        RateLimitResult result   = rateLimitService.check(clientId, endpoint, tier);
        CheckResponse response   = CheckResponse.from(clientId, endpoint, result);
        HttpHeaders headers      = buildRateLimitHeaders(result);

        if (!result.isAllowed()) {
            return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                    .headers(headers)
                    .body(response);
        }
        return ResponseEntity.ok().headers(headers).body(response);
    }

    /**
     * Returns current rate limit stats for a given client.
     * Intentionally simple — does a dry-run check for all endpoints.
     */
    @GetMapping("/stats/{clientId}")
    public ResponseEntity<List<CheckResponse>> stats(@PathVariable String clientId,
                                                     HttpServletRequest request) {
        // Tier comes from JWT; if caller is an admin querying another client, use standard
        String tier = request.getAttribute("tier") != null
                ? (String) request.getAttribute("tier")
                : "standard";

        List<String> watchedEndpoints = List.of("GET:/products", "POST:/orders", "*");

        List<CheckResponse> responses = watchedEndpoints.stream()
                .map(ep -> {
                    RateLimitResult r = rateLimitService.check(clientId, ep, tier);
                    return CheckResponse.from(clientId, ep, r);
                })
                .toList();

        return ResponseEntity.ok(responses);
    }

    /** Admin: create or update a rate limit rule. */
    @PostMapping("/rules")
    public ResponseEntity<RateLimitRule> upsertRule(@RequestBody RateLimitRule rule) {
        rateLimitService.upsertRule(rule);
        return ResponseEntity.status(HttpStatus.CREATED).body(rule);
    }

    /** Admin: list all configured rules. */
    @GetMapping("/rules")
    public ResponseEntity<List<RateLimitRule>> listRules() {
        return ResponseEntity.ok(rateLimitService.listRules());
    }

    private HttpHeaders buildRateLimitHeaders(RateLimitResult result) {
        HttpHeaders headers = new HttpHeaders();
        headers.set("X-RateLimit-Limit",     String.valueOf(result.getLimit()));
        headers.set("X-RateLimit-Remaining", String.valueOf(result.getRemaining()));
        headers.set("X-RateLimit-Reset",     String.valueOf(result.getResetAtMs()));
        if (!result.isAllowed()) {
            headers.set("Retry-After", String.valueOf(result.retryAfterMs() / 1000));
        }
        return headers;
    }
}
