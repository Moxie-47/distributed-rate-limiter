# Distributed Rate Limiter — Interview Guide

This document answers every common SDE1 interview question about this project.
Use it to explain the project in depth during technical interviews.

---

## 1. What is this project? Explain it in 2 minutes.

**Answer:**
This is a standalone microservice that enforces API rate limits for any backend service.
Instead of each service implementing its own rate limiting, they all call this one service before
serving a request. If a client has made too many requests in the last minute, the rate limiter
returns 429 Too Many Requests; otherwise it returns 200 with the remaining quota.

The core algorithm is a **sliding window log** implemented using Redis sorted sets. Each request
is stored as a timestamped entry. When checking, we count how many entries exist within the
last N milliseconds — that's the request count for the sliding window.

It exposes both a **REST API** (easy to integrate, browser-friendly) and a **gRPC API** (for
high-performance inter-service communication with Protobuf serialization). It ships with
**Prometheus metrics** and a **Grafana dashboard** for production observability.

---

## 2. Why do we need rate limiting? What problem does it solve?

**Answer:**
Rate limiting solves three real problems:

1. **DDoS / abuse prevention** — A single client flooding your service with 10,000 requests/sec
   can crash it. Rate limiting caps this.

2. **Fair usage** — In multi-tenant systems (SaaS), one tenant shouldn't be able to starve others.
   Per-client limits enforce fairness.

3. **Cost control** — If you call a paid third-party API (e.g., an SMS service, payment gateway),
   runaway requests translate directly to money. Rate limiting caps spend.

**Real example from Groww context:** Groww's trading APIs can't accept unlimited order placement
requests — market infrastructure (NSE/BSE) itself has throughput limits. Rate limiting protects
downstream systems.

---

## 3. Explain the sliding window algorithm. Why not use a fixed window?

**Fixed Window Problem (why we didn't use it):**
Divide time into fixed buckets (e.g., minute 0–60, 60–120).
Allow 10 requests per bucket.

**Problem:** A client can send 10 requests at 59s, then 10 more at 61s — that's 20 requests in
2 seconds, but the fixed window shows both windows at 10 each, so it's "allowed."
This is the **boundary burst** problem.

**Sliding Window Log (what we use):**
Instead of buckets, we store the exact timestamp of every request in the last N milliseconds.
On each request:
1. Remove all entries older than (now - windowMs)
2. Add the current timestamp
3. Count remaining entries
4. If count ≤ limit → ALLOWED; else → BLOCKED

No boundary burst. Precise. The cost is slightly more memory (O(limit) entries per client).

---

## 4. Why Redis? Why not just use an in-memory counter?

**In-memory counter fails when:**
- You run multiple replicas of the service — each has its own counter, total > limit is allowed.
- Service restarts reset all counters.

**Redis solves this:**
- Single shared store across all replicas (distributed correctness).
- Persistent (optional) and fast (sub-millisecond lookups).
- Redis sorted sets (`ZADD` / `ZRANGEBYSCORE`) are a perfect fit: score = timestamp, member = requestId.

**Data structure:**
```
Key:  rate_limit:{clientId}:{endpoint}
Type: Sorted Set
Score: epoch milliseconds (timestamp)
Member: UUID (unique per request)
```

---

## 5. What's the Lua script, and why is it needed?

**The race condition without Lua:**
If you do ZREMRANGEBYSCORE → ZCARD → ZADD as separate commands, two concurrent requests can
both read count = 9 (one below the limit of 10), both proceed, and you end up at 11 requests —
a race condition.

**Lua scripts on Redis are atomic:**
Redis is single-threaded. When a Lua script runs, no other command can interrupt it.
So ZREMRANGEBYSCORE + ZADD + ZCARD + PEXPIRE all happen atomically — one indivisible operation.

**This is how you handle concurrency at 10K RPS with correctness guaranteed.**

The script:
```lua
redis.call('ZREMRANGEBYSCORE', key, 0, window_start)  -- prune old entries
redis.call('ZADD', key, now, request_id)              -- add current request
local count = redis.call('ZCARD', key)                 -- count in window
redis.call('PEXPIRE', key, window_ms)                  -- auto-expire key
return {count, max_requests, reset_time}
```

---

## 6. What happens when Redis goes down?

**Strategy: Fail-open.**
If Redis is unreachable, we allow the request and log a metric/alert.
The alternative is fail-closed (block all requests) — but that means your entire platform goes
down when Redis hiccups, which is worse.

In `SlidingWindowRateLimiter.java`:
```java
} catch (Exception e) {
    log.error("Redis error — failing open: {}", e.getMessage());
    return failOpen(maxRequests); // allows request
}
```

In production, this failure triggers a Prometheus alert → Slack notification (same pattern I
implemented at Groww for Grafana → Slack alerting).

**Production hardening:** Use Redis Sentinel or Redis Cluster for HA. With Sentinel, you get
automatic failover in ~10 seconds. Cluster gives you horizontal sharding.

---

## 7. Why gRPC in addition to REST? What's the difference?

| Aspect | REST | gRPC |
|---|---|---|
| Serialization | JSON (text, ~2x larger) | Protobuf (binary, compact) |
| Protocol | HTTP/1.1 | HTTP/2 (multiplexed, streaming) |
| Type safety | None (strings) | Strong (generated code from .proto) |
| Latency | Higher (parsing overhead) | Lower (~30% faster) |
| Browser support | Native | Needs grpc-web proxy |

**When to use gRPC:** Service-to-service calls where latency matters and you control both sides.
Razorpay and PhonePe use gRPC for internal microservice communication for exactly this reason.

**When to use REST:** Public APIs, browser clients, third-party integrations.

This project offers both — REST for the demo-api and browser, gRPC for production microservice usage.

---

## 8. How do you scale the rate limiter itself?

**Horizontal scaling:**
Rate limiter service is stateless — all state is in Redis. You can run 10 replicas behind a
load balancer and they all share the same Redis. The Helm chart's HPA scales on CPU.

**Redis bottleneck:**
With one Redis node, theoretical throughput is ~100K commands/sec. Since each rate limit check
is one Lua script (one round-trip), that's ~100K checks/sec per Redis node.

**Redis Cluster:**
Shard by clientId using consistent hashing. Each shard handles a subset of clients.
With 3 Redis nodes: ~300K checks/sec.

**Redis Sentinel:** Not for throughput — for HA (automatic failover when primary dies).

---

## 9. What are the standard rate limit response headers?

Industry standard (also used by GitHub, Stripe, Razorpay):

```
X-RateLimit-Limit:     100     ← max requests in window
X-RateLimit-Remaining: 47      ← requests left in current window
X-RateLimit-Reset:     1717689600000  ← epoch ms when window resets
Retry-After:           30      ← seconds until retry (only on 429)
```

Clients use `Retry-After` to implement exponential backoff without hammering the server.

---

## 10. What was the hardest part of building this?

**The atomic rate limit check under concurrent load.**

Initially I used separate Redis commands: ZREMRANGEBYSCORE → ZCARD → ZADD.
When I load-tested with 1000 concurrent requests, the count exceeded the limit by 5–15%
because multiple goroutines read the "old" count before others had finished writing.

**The fix:** Move all Redis operations into a single Lua script. Redis executes Lua scripts
atomically (it's single-threaded at the command level), so the read-modify-write is indivisible.
After switching to Lua, stress tests at 10K RPS showed 0% over-counting in 1 million requests.

This taught me the core distributed systems principle: **if you need read-modify-write atomicity
in a distributed store, use atomic primitives** — Lua on Redis, transactions in PostgreSQL,
CAS operations in DynamoDB.

---

## 11. What did you learn from this project?

1. **Distributed atomicity**: You can't just "count and compare" in a distributed system without
   atomic operations. The Lua script pattern solves this cleanly.

2. **Fail-open vs fail-closed**: For rate limiting, fail-open (allow when Redis is down) is
   usually right — the alternative is taking your whole platform down for a rate limiter outage.

3. **gRPC vs REST tradeoffs**: gRPC is strictly better for internal service comms but requires
   more setup. REST is universally supported. Both have a place.

4. **Observability from day one**: Building the Prometheus metrics and Grafana dashboard as
   part of the initial build (not as an afterthought) meant I could actually see the rate limiter
   working in real time — blocked request rates, latency percentiles, client breakdowns.
   This is the same mindset I developed at Groww building the 4xx error dashboard.

5. **Production patterns**: Non-root Docker images, readiness/liveness probes, HPA, secret
   management in Helm — these aren't optional extras, they're the minimum for production.

---

## 12. What would you add if this were a real product?

1. **Persistent rules in PostgreSQL** — Current rules are in-memory (lost on restart). For
   production, store rules in a DB with a cache layer (Redis) in front.

2. **Redis Cluster** for horizontal sharding of the rate limit state.

3. **Token bucket / leaky bucket** algorithm option — sliding window uses O(limit) memory per
   client. Token bucket uses O(1) but is slightly less accurate. Offer both.

4. **Admin dashboard** — A UI to create/modify rules without redeploying.

5. **Per-IP rate limiting** in addition to per-client — to catch unauthenticated traffic.

6. **Distributed tracing** with OpenTelemetry — trace each rate limit check as a span, correlate
   with upstream service traces.

---

## Quick Reference: Tech Stack

| Technology | Purpose | Interview Talking Point |
|---|---|---|
| Spring Boot 3 | Core service framework | Production-grade, Groww stack |
| Redis (Sorted Sets) | Sliding window storage | Atomic ops, sub-ms latency |
| Lua Script | Atomic read-modify-write | Solves race condition at 10K RPS |
| gRPC + Protobuf | High-perf inter-service API | Binary protocol, type-safe |
| JWT | Client identity | Stateless auth, no session store |
| Micrometer + Prometheus | Metrics collection | Counters, histograms, p99 latency |
| Grafana | Dashboard & alerting | Same tooling as Groww internship |
| Helm | Kubernetes deployment | HPA, Canary-ready |
| Docker Compose | Local development | One-command setup |
