import { useState } from 'react';
import StatsCards from './components/StatsCards';
import RequestFire from './components/RequestFire';
import ClientTable from './components/ClientTable';
import { FireResult } from './api/client';

export default function App() {
    const [stats, setStats] = useState({ total: 0, allowed: 0, blocked: 0 });

    function handleResult(r: FireResult) {
        setStats(prev => ({
            total:   prev.total + 1,
            allowed: prev.allowed + (r.allowed ? 1 : 0),
            blocked: prev.blocked + (r.allowed ? 0 : 1),
        }));
    }

    return (
        <div style={{
            minHeight: '100vh',
            background: '#0f0f1a',
            color: '#e2e8f0',
            fontFamily: 'system-ui, sans-serif',
            padding: '32px 40px',
        }}>
            <header style={{ marginBottom: 32 }}>
                <h1 style={{ margin: 0, fontSize: 24, fontWeight: 700, color: '#e2e8f0' }}>
                    Distributed Rate Limiter
                </h1>
                <p style={{ margin: '4px 0 0', color: '#64748b', fontSize: 14 }}>
                    Sliding window · Redis sorted sets · gRPC + REST · Prometheus metrics
                </p>
            </header>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
                <StatsCards
                    total={stats.total}
                    allowed={stats.allowed}
                    blocked={stats.blocked}
                    activeClients={3}
                />

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24 }}>
                    <RequestFire onResult={handleResult} />
                    <ClientTable />
                </div>

                <div style={{
                    background: '#1e1e2e',
                    border: '1px solid #2d2d44',
                    borderRadius: 12,
                    padding: 20,
                    fontSize: 13,
                    color: '#64748b',
                }}>
                    <strong style={{ color: '#94a3b8' }}>How it works:</strong>{' '}
                    The demo-api calls the rate-limiter-service before serving each request.
                    The limiter uses a Redis sorted set + Lua script (atomic) to implement a sliding window.
                    Free tier: <strong style={{ color: '#94a3b8' }}>10 req/min</strong> ·
                    Standard: <strong style={{ color: '#60a5fa' }}>100 req/min</strong> ·
                    Premium: <strong style={{ color: '#a78bfa' }}>1000 req/min</strong>.
                    <br />
                    Fire 15+ requests with <code style={{ color: '#86efac' }}>free-client-1</code> to see 429s in action.
                </div>
            </div>
        </div>
    );
}
