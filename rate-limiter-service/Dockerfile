# ── Build Stage (Maven + Protobuf compilation) ──────────────────────────────
FROM maven:3.9-eclipse-temurin-17 AS builder
WORKDIR /app

# Cache Maven deps as a separate layer (only re-downloads when pom.xml changes)
COPY pom.xml .
RUN mvn dependency:resolve -q 2>/dev/null; true

COPY src ./src
RUN mvn clean package -DskipTests -q

# ── Runtime Stage (ARM64 + amd64 compatible, non-root) ─────────────────────
FROM eclipse-temurin:17-jre-jammy AS runtime

RUN apt-get update \
    && apt-get install -y --no-install-recommends curl \
    && rm -rf /var/lib/apt/lists/*

RUN groupadd -r appgroup && useradd -r -g appgroup appuser
USER appuser

WORKDIR /app
COPY --from=builder /app/target/rate-limiter-service-1.0.0.jar app.jar

EXPOSE 8080 9090

ENTRYPOINT ["java", "-jar", "app.jar"]
