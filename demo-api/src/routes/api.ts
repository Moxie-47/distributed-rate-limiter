import { Router } from 'express';
import { rateLimitMiddleware } from '../middleware/rateLimitMiddleware';

const router = Router();

// Simulate different clients with different tiers
const CLIENTS = {
    'free-client-1':     'free',
    'standard-client-1': 'standard',
    'premium-client-1':  'premium',
} as const;

// GET /products — rate limited per client
router.get('/products', async (req, res) => {
    const clientId = (req.query.clientId as string) || 'free-client-1';
    const tier     = CLIENTS[clientId as keyof typeof CLIENTS] || 'free';

    await rateLimitMiddleware(clientId, tier)(req, res, () => {
        res.json({
            data: [
                { id: 1, name: 'Widget A', price: 9.99 },
                { id: 2, name: 'Widget B', price: 19.99 },
            ],
            meta: {
                clientId,
                tier,
                rateLimitRemaining: res.locals.rateLimitResult?.remaining,
            },
        });
    });
});

// POST /orders — rate limited (stricter)
router.post('/orders', async (req, res) => {
    const clientId = (req.query.clientId as string) || 'free-client-1';
    const tier     = CLIENTS[clientId as keyof typeof CLIENTS] || 'free';

    await rateLimitMiddleware(clientId, tier)(req, res, () => {
        res.status(201).json({
            orderId: Math.random().toString(36).substring(2, 10).toUpperCase(),
            status: 'PLACED',
            clientId,
            tier,
            rateLimitRemaining: res.locals.rateLimitResult?.remaining,
        });
    });
});

export default router;
