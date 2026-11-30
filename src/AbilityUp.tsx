import { useState } from 'react';
import { ABILITY_UP_KEY, type AbilityUp } from './lib/analysis';

function read(id: number): AbilityUp | null {
  try { const v = JSON.parse(sessionStorage.getItem(ABILITY_UP_KEY) || 'null') as AbilityUp | null; return v && v.id === id ? v : null; } catch { return null; }
}

// 와드 저장 직후: 이번 기록으로 오른 능력
export function AbilityUpCard({ id }: { id: number }) {
  const [up, setUp] = useState(() => read(id));
  if (!up) return null;
  const close = () => { try { sessionStorage.removeItem(ABILITY_UP_KEY); } catch { /* ignore */ } setUp(null); };
  const [o0, o1] = up.overall;
  return (
    <div className="card col" style={{ gap: 10, border: '1px solid var(--accent-border)', background: 'var(--accent-bg)' }}>
      <div className="between">
        <span className="display" style={{ fontSize: 22, letterSpacing: 1 }}>ABILITY UP</span>
        <button type="button" className="btn btn-ghost" style={{ minHeight: 32 }} onClick={close} aria-label="닫기">닫기</button>
      </div>
      <div className="col" style={{ gap: 6 }}>
        {up.rows.map((r) => (
          <div key={r.d} className="between">
            <span style={{ fontWeight: 700 }}>{r.d}</span>
            <span className="num">
              <span className="muted">{r.from ?? '—'}</span>
              <span className="muted"> → </span>
              <b style={{ fontSize: 18 }}>{r.to}</b>
              <span style={{ color: 'var(--accent-text)', fontWeight: 800, marginLeft: 8 }}>{r.from === null ? 'NEW' : '+' + (r.to - r.from)}</span>
            </span>
          </div>
        ))}
      </div>
      {o1 !== null && o0 !== o1 && <span className="small muted">종합 {o0 ?? '—'} → <b style={{ color: 'var(--text)' }}>{o1}</b></span>}
      <a href="#/settings" className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>내 강점·약점 보기 ›</a>
    </div>
  );
}
