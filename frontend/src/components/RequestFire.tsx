import { useState } from 'react';
import { fireRequest, FireResult } from '../api/client';

const CLIENTS   = ['free-client-1', 'standard-client-1', 'premium-client-1'];
const ENDPOINTS = ['GET:/products', 'POST:/orders'];

interface Props {
    onResult: (r: FireResult) => void;
}

export default function RequestFire({ onResult }: Props) {
    const [clientId,  setClientId]  = useState(CLIENTS[0]);
    const [endpoint,  setEndpoint]  = useState(ENDPOINTS[0]);
    const [burst,     setBurst]     = useState(5);
    const [firing,    setFiring]    = useState(false);
    const [log,       setLog]       = useState<FireResult[]>([]);

    const fire = async () => {
        setFiring(true);
        const results: FireResult[] = [];

        for (let i = 0; i < burst; i++) {
            const r = await fireRequest(clientId, endpoint);
            results.push(r);
            onResult(r);
            // Small delay so we can watch the counter update
            await new Promise(res => setTimeout(res, 80));
        }

        setLog(prev => [...results, ...prev].slice(0, 50));
        setFiring(false);
    };

    return (
        <div style={{ background: '#1e1e2e', border: '1px solid #2d2d44', borderRadius: 12, padding: 24 }}>
            <h3 style={{ color: '#e2e8f0', margin: '0 0 16px' }}>Fire Requests</h3>

            <div style={{ display: 'flex', gap: 12, marginBottom: 16, flexWrap: 'wrap' }}>
                <select value={clientId} onChange={e => setClientId(e.target.value)} style={selectStyle}>
                    {CLIENTS.map(c => <option key={c}>{c}</option>)}
                </select>

                <select value={endpoint} onChange={e => setEndpoint(e.target.value)} style={selectStyle}>
                    {ENDPOINTS.map(e => <option key={e}>{e}</option>)}
                </select>

                <input
                    type="number" min={1} max={50} value={burst}
                    onChange={e => setBurst(Number(e.target.value))}
                    style={{ ...selectStyle, width: 80 }}
                />

                <button onClick={fire} disabled={firing} style={{
                    background: firing ? '#4b5563' : '#6366f1',
                    color: '#fff', border: 'none', borderRadius: 8,
                    padding: '8px 20px', cursor: firing ? 'not-allowed' : 'pointer',
                    fontWeight: 600, fontSize: 14,
                }}>
                    {firing ? 'Firing…' : `Fire ${burst} Requests`}
                </button>
            </div>

            {/* Request log */}
            <div style={{ maxHeight: 220, overflowY: 'auto', fontFamily: 'monospace', fontSize: 12 }}>
                {log.map((r, i) => (
                    <div key={i} style={{
                        padding: '4px 8px', borderRadius: 4, marginBottom: 2,
                        background: r.allowed ? '#14532d33' : '#7f1d1d33',
                        color: r.allowed ? '#86efac' : '#fca5a5',
                    }}>
                        {r.allowed ? '✓ ALLOWED' : '✗ BLOCKED'} &nbsp;
                        {r.clientId} → {r.endpoint} &nbsp;
                        {r.allowed ? `remaining: ${r.remaining}` : `HTTP ${r.status}`}
                    </div>
                ))}
            </div>
        </div>
    );
}

const selectStyle: React.CSSProperties = {
    background: '#0f0f1a',
    color: '#e2e8f0',
    border: '1px solid #2d2d44',
    borderRadius: 8,
    padding: '8px 12px',
    fontSize: 13,
};
