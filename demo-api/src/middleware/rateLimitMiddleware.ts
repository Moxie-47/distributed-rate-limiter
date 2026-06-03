import { Request, Response, NextFunction } from 'express';
import { checkRateLimit } from '../rateLimiterClient';

/**
 * Express middleware that enforces rate limits via the rate-limiter-service.
 * Attaches rate limit result to res.locals for downstream use.
 */
export function rateLimitMiddleware(clientId: string, tier = 'free') {
    return async (req: Request, res: Response, next: NextFunction) => {
        const endpoint = `${req.method}:${req.path}`;
        const result   = await checkRateLimit(clientId, endpoint, tier);

        // Pass rate limit headers through (standard industry pattern)
        res.setHeader('X-RateLimit-Limit',     result.limit);
        res.setHeader('X-RateLimit-Remaining', result.remaining);
        res.setHeader('X-RateLimit-Reset',     result.resetAtMs);

        if (!result.allowed) {
            res.setHeader('Retry-After', Math.ceil(result.retryAfterMs / 1000));
            res.status(429).json({
                error: 'Too Many Requests',
                message: `Rate limit exceeded. Retry after ${Math.ceil(result.retryAfterMs / 1000)}s.`,
                retryAfterMs: result.retryAfterMs,
                clientId,
            });
            return;
        }

        res.locals.rateLimitResult = result;
        next();
    };
}
