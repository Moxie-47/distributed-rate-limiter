import axios from 'axios';

const demoApi      = axios.create({ baseURL: '/api' });
const rateLimiterApi = axios.create({ baseURL: '/ratelimit' });

export interface FireResult {
    clientId: string;
    endpoint: string;
    allowed: boolean;
    remaining: number;
    status: number;
}

// Fire a single request through demo-api and observe if it gets blocked
export async function fireRequest(clientId: string, endpoint: string): Promise<FireResult> {
    try {
        const url = endpoint === 'GET:/products'
            ? `/products?clientId=${clientId}`
            : `/orders?clientId=${clientId}`;

        const method = endpoint.startsWith('POST') ? 'post' : 'get';
        const resp   = await demoApi({ method, url });

        return {
            clientId,
            endpoint,
            allowed: true,
            remaining: resp.data?.meta?.rateLimitRemaining ?? resp.data?.rateLimitRemaining ?? 0,
            status: resp.status,
        };
    } catch (err: any) {
        const data = err?.response?.data || {};
        return {
            clientId,
            endpoint,
            allowed: false,
            remaining: 0,
            status: err?.response?.status || 500,
        };
    }
}

export interface RulePayload {
    endpoint: string;
    maxRequests: number;
    windowMs: number;
    tier: string;
}

export async function fetchRules() {
    const { data } = await rateLimiterApi.get('/rules');
    return data;
}

export async function createRule(rule: RulePayload) {
    const { data } = await rateLimiterApi.post('/rules', rule);
    return data;
}
