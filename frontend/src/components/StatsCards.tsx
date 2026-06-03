interface Props {
    total: number;
    allowed: number;
    blocked: number;
    activeClients: number;
}

export default function StatsCards({ total, allowed, blocked, activeClients }: Props) {
    const blockRate = total > 0 ? ((blocked / total) * 100).toFixed(1) : '0.0';

    const cards = [
        { label: 'Total Requests', value: total, color: '#6366f1' },
        { label: 'Allowed',        value: allowed, color: '#22c55e' },
        { label: 'Blocked (429)',  value: blocked,  color: '#ef4444' },
        { label: 'Block Rate',     value: `${blockRate}%`, color: '#f59e0b' },
    ];

    return (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
            {cards.map(({ label, value, color }) => (
                <div key={label} style={{
                    background: '#1e1e2e',
                    border: `1px solid ${color}33`,
                    borderRadius: 12,
                    padding: '20px 24px',
                }}>
                    <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 8 }}>{label}</div>
                    <div style={{ color, fontSize: 32, fontWeight: 700, fontFamily: 'monospace' }}>
                        {value}
                    </div>
                </div>
            ))}
        </div>
    );
}
