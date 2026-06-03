import { useEffect, useState } from 'react';
import { fetchRules } from '../api/client';

interface Rule {
    endpoint: string;
    maxRequests: number;
    windowMs: number;
    tier: string;
}

export default function ClientTable() {
    const [rules, setRules] = useState<Rule[]>([]);

    useEffect(() => {
        fetchRules().then(setRules).catch(() => {});
        const id = setInterval(() => fetchRules().then(setRules).catch(() => {}), 10_000);
        return () => clearInterval(id);
    }, []);

    return (
        <div style={{ background: '#1e1e2e', border: '1px solid #2d2d44', borderRadius: 12, padding: 24 }}>
            <h3 style={{ color: '#e2e8f0', margin: '0 0 16px' }}>Active Rate Limit Rules</h3>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                    <tr style={{ color: '#64748b', textAlign: 'left' }}>
                        <th style={th}>Tier</th>
                        <th style={th}>Endpoint</th>
                        <th style={th}>Max Requests</th>
                        <th style={th}>Window</th>
                    </tr>
                </thead>
                <tbody>
                    {rules.map((r, i) => (
                        <tr key={i} style={{ borderTop: '1px solid #1a1a2e' }}>
                            <td style={td}>
                                <span style={{
                                    background: tierColor(r.tier) + '22',
                                    color: tierColor(r.tier),
                                    padding: '2px 8px', borderRadius: 99, fontSize: 11,
                                }}>
                                    {r.tier}
                                </span>
                            </td>
                            <td style={{ ...td, fontFamily: 'monospace', color: '#94a3b8' }}>{r.endpoint}</td>
                            <td style={td}>{r.maxRequests} req</td>
                            <td style={td}>{r.windowMs / 1000}s</td>
                        </tr>
                    ))}
                </tbody>
            </table>
        </div>
    );
}

const th: React.CSSProperties = { padding: '8px 12px', fontWeight: 600 };
const td: React.CSSProperties = { padding: '10px 12px', color: '#e2e8f0' };

function tierColor(tier: string) {
    if (tier === 'premium') return '#a78bfa';
    if (tier === 'standard') return '#60a5fa';
    return '#94a3b8';
}
