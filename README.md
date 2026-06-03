# Distributed Rate Limiter

A production-grade rate limiting microservice built with Spring Boot 3, Redis, gRPC, and Prometheus.

## What It Does

Any backend service can call this microservice to enforce request rate limits — preventing DDoS,
ensuring fair usage across clients, and protecting downstream systems.

**Core idea:** Before serving a request, your service asks the rate limiter:
_"Is client X allowed to call endpoint Y right now?"_

```
demo-api  →  POST /api/v1/ratelimit/check  →  rate-limiter-service  →  Redis
              { clientId, endpoint }            Lua script (atomic)
                                          ←  { allowed, remaining, resetAtMs }
```

## Architecture

```
┌─────────────┐   REST/gRPC    ┌──────────────────────┐    Lua script   ┌───────┐
│  demo-api   │ ─────────────► │ rate-limiter-service  │ ──────────────► │ Redis │
│ (Node.js)   │                │   (Spring Boot 3)     │                 │  7    │
└─────────────┘                └──────────────────────┘                 └───────┘
       ▲                                │
       │                                │ /actuator/prometheus
  ┌──────────┐                    ┌────────────┐    ┌─────────┐
  │ frontend │                    │ Prometheus  │───►│ Grafana │
  │  (React) │                    └────────────┘    └─────────┘
  └──────────┘
```

## Algorithm: Sliding Window Log (Redis Sorted Sets)

Each request is stored as a timestamped entry in a Redis sorted set.
A Lua script runs atomically to prune old entries, count current ones, and decide allow/block.

```
Key:  rate_limit:{clientId}:{endpoint}
Type: Sorted Set  (score = timestamp ms, member = uuid)

On each request:
  ZREMRANGEBYSCORE  — remove entries outside the window
  ZADD              — add current request
  ZCARD             — count requests in window
  PEXPIRE           — auto-expire key
  → if count ≤ limit: ALLOWED (return remaining, resetAt)
  → if count > limit: BLOCKED (return retryAfterMs)
```

**Why Lua?** Redis executes Lua scripts atomically. The read-modify-write is indivisible —
no race conditions even at 10K concurrent requests.

**Why Sliding Window over Fixed Window?**
Fixed windows have a boundary burst problem: a client can send 2× the limit in a short burst
at window boundaries. Sliding windows are precise — always count the last N milliseconds.

## Tech Stack

| Layer | Technology |
|---|---|
| Core service | Spring Boot 3.2 + Java 17 |
| Rate limit store | Redis 7 (Sorted Sets + Lua) |
| REST API | Spring MVC |
| gRPC API | grpc-spring-boot-starter + Protobuf |
| Auth | JWT (JJWT — per-client identity) |
| Metrics | Micrometer + Prometheus |
| Dashboards | Grafana (pre-provisioned) |
| Demo client | Node.js + TypeScript + Express |
| Frontend | React + Vite + TypeScript |
| Local dev | Docker Compose |
| Production | Helm + Kubernetes (HPA) |

## REST API

```
POST /api/v1/ratelimit/check             — Check if request is allowed
GET  /api/v1/ratelimit/stats/{clientId} — Current usage for a client
POST /api/v1/ratelimit/rules             — Create / update a rule
GET  /api/v1/ratelimit/rules             — List all rules
GET  /actuator/prometheus                — Prometheus metrics
GET  /actuator/health                    — Kubernetes health check
```

**Request:**
```json
POST /api/v1/ratelimit/check
Authorization: Bearer <jwt>

{ "endpoint": "GET:/products", "tier": "free" }
```

**Response (allowed):**
```json
HTTP 200
X-RateLimit-Limit: 10
X-RateLimit-Remaining: 7
X-RateLimit-Reset: 1717689600000

{ "allowed": true, "remaining": 7, "limit": 10, "resetAtMs": 1717689600000 }
```

**Response (blocked):**
```json
HTTP 429
Retry-After: 30

{ "allowed": false, "remaining": 0, "retryAfterMs": 30000 }
```

## gRPC API (port 9090)

```proto
service RateLimiterService {
  rpc CheckRateLimit(RateLimitRequest) returns (RateLimitResponse);
  rpc GetStats(StatsRequest) returns (StatsResponse);
}
```

## Default Rules (seeded at startup)

| Tier | Max Requests | Window |
|---|---|---|
| free | 10 | 1 minute |
| standard | 100 | 1 minute |
| premium | 1,000 | 1 minute |

Rules can be overridden per-endpoint via the `/rules` API.

## Prometheus Metrics

```
ratelimit_requests_total{client_id, endpoint, result="allowed|blocked"}
ratelimit_check_duration_seconds{quantile}   — p50, p95, p99 latency
```

## Quick Start (Docker Compose)

```bash
git clone <repo>
cd distributed-rate-limiter

# Build Spring Boot jar first
cd rate-limiter-service && mvn clean package -DskipTests && cd ..

# Start everything (Redis, Spring Boot, Node demo-api, React frontend, Prometheus, Grafana)
docker-compose up --build
```

| Service | URL |
|---|---|
| Frontend dashboard | http://localhost:5173 |
| Rate limiter (REST) | http://localhost:8080 |
| Rate limiter (gRPC) | localhost:9090 |
| Demo API | http://localhost:3000 |
| Grafana | http://localhost:3001 (admin/admin) |
| Prometheus | http://localhost:9091 |

### Generate a Test JWT

```bash
# Using jwt.io or Node:
node -e "
const jwt = require('jsonwebtoken');
console.log(jwt.sign({ sub: 'free-client-1', tier: 'free' }, 'change-this-in-production-min-32-chars'));
"
```

### Test the Rate Limiter

```bash
TOKEN="<jwt from above>"

# Fire requests — watch remaining count drop
for i in {1..12}; do
  curl -s -o /dev/null -w "%{http_code}\n" \
    -X POST http://localhost:8080/api/v1/ratelimit/check \
    -H "Authorization: Bearer $TOKEN" \
    -H "Content-Type: application/json" \
    -d '{"endpoint":"GET:/products"}'
done
# First 10: 200, last 2: 429
```

## Production Deployment (Helm)

```bash
# Build and push image
docker build -t rate-limiter-service:1.0.0 ./rate-limiter-service

# Install with Helm
helm install rate-limiter ./helm/rate-limiter \
  --set jwt.secret="<your-secret>" \
  --set redis.host="<your-redis-host>"

# Check HPA
kubectl get hpa
```

## Project Structure

```
distributed-rate-limiter/
├── rate-limiter-service/   Spring Boot core (REST + gRPC + metrics)
├── demo-api/               Node.js service using the rate limiter
├── frontend/               React dashboard (live stats + request tester)
├── infra/                  Prometheus config + Grafana dashboards
├── helm/                   Helm chart (Deployment, Service, HPA)
├── docker-compose.yml      One-command local setup
└── docs/
    └── INTERVIEW_GUIDE.md  All interview Q&A for this project
```

## Key Design Decisions

| Decision | Choice | Why |
|---|---|---|
| Algorithm | Sliding window log | No boundary burst; precise counting |
| Atomicity | Redis Lua script | Read-modify-write without race conditions |
| Failure mode | Fail-open | Rate limiter outage shouldn't take down platform |
| Rule storage | In-memory (ConcurrentHashMap) | Fast reads; production would add PostgreSQL backing |
| Docker base image | Non-root (`eclipse-temurin:17-jre-alpine`) | Security hardening (same as Groww) |
