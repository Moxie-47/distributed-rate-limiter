package com.ratelimiter.grpc;

import com.ratelimiter.grpc.proto.RateLimitRequest;
import com.ratelimiter.grpc.proto.RateLimitResponse;
import com.ratelimiter.grpc.proto.RateLimiterServiceGrpc;
import com.ratelimiter.grpc.proto.StatsRequest;
import com.ratelimiter.grpc.proto.StatsResponse;
import com.ratelimiter.model.RateLimitResult;
import com.ratelimiter.service.RateLimitService;
import io.grpc.stub.StreamObserver;
import lombok.RequiredArgsConstructor;
import net.devh.boot.grpc.server.service.GrpcService;

@GrpcService
@RequiredArgsConstructor
public class RateLimitGrpcService extends RateLimiterServiceGrpc.RateLimiterServiceImplBase {

    private final RateLimitService rateLimitService;

    @Override
    public void checkRateLimit(RateLimitRequest request, StreamObserver<RateLimitResponse> observer) {
        RateLimitResult result = rateLimitService.check(
                request.getClientId(),
                request.getEndpoint(),
                "standard" // gRPC callers default to standard tier
        );

        RateLimitResponse response = RateLimitResponse.newBuilder()
                .setAllowed(result.isAllowed())
                .setRemaining(result.getRemaining())
                .setLimit(result.getLimit())
                .setResetAt(result.getResetAtMs())
                .setRetryAfterMs(result.retryAfterMs())
                .build();

        observer.onNext(response);
        observer.onCompleted();
    }

    @Override
    public void getStats(StatsRequest request, StreamObserver<StatsResponse> observer) {
        // Lightweight stats: check current usage across common endpoints
        String clientId = request.getClientId();
        int total = 0, allowed = 0, blocked = 0;

        for (String endpoint : new String[]{"GET:/products", "POST:/orders", "*"}) {
            RateLimitResult r = rateLimitService.check(clientId, endpoint, "standard");
            total++;
            if (r.isAllowed()) allowed++; else blocked++;
        }

        StatsResponse response = StatsResponse.newBuilder()
                .setClientId(clientId)
                .setTotalRequests(total)
                .setAllowed(allowed)
                .setBlocked(blocked)
                .build();

        observer.onNext(response);
        observer.onCompleted();
    }
}
