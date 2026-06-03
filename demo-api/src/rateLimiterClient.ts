import axios, { AxiosError } from 'axios';
import jwt from 'jsonwebtoken';

const RATE_LIMITER_URL = process.env.RATE_LIMITER_URL || 'http://localhost:8080';
const JWT_SECRET       = process.env.JWT_SECRET       || 'change-this-in-production-min-32-chars';

// Each "client" of demo-api gets a JWT signed with their clientId and tier
export function generateToken(clientId: string, tier = 'free'): string {
    return jwt.sign({ sub: clientId, tier }, JWT_SECRET, { expiresIn: '1h' });
}

export interface RateLimitCheckResult {
    allowed: boolean;
    remaining: number;
    limit: number;
    resetAtMs: number;
    retryAfterMs: number;
    clientId: string;
    endpoint: string;
}

export async function checkRateLimit(
    clientId: string,
    endpoint: string,
    tier = 'free'
): Promise<RateLimitCheckResult> {
    const token = generateToken(clientId, tier);

    try {
        const response = await axios.post<RateLimitCheckResult>(
            `${RATE_LIMITER_URL}/api/v1/ratelimit/check`,
            { endpoint },
            {
                headers: { Authorization: `Bearer ${token}` },
                // Don't throw on 429 — we handle it ourselves
                validateStatus: (status) => status < 500,
            }
        );
        return response.data;
    } catch (err) {
        // If rate-limiter-service is down, fail-open (allow the request)
        console.error('[rate-limit-client] Service unreachable, failing open:', (err as AxiosError).message);
        return {
            allowed: true,
            remaining: 999,
            limit: 999,
            resetAtMs: Date.now() + 60_000,
            retryAfterMs: 0,
            clientId,
            endpoint,
        };
    }
}
