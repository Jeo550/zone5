import { useState } from 'react';
import { ABILITY_UP_KEY, axisName, type AbilityUp } from './lib/analysis';

function read(id: number): AbilityUp | null {
  try { const v = JSON.parse(sessionStorage.getItem(ABILITY_UP_KEY) || 'null') as AbilityUp | null; return v && v.id === id ? v : null; } catch { return null; }
}

// 와드 저장 직후: 최고 무게 갱신, 1RM 다시 재기 권유, 오른 능력
export function AbilityUpCard({ id }: { id: number }) {
  const [up, setUp] = useState(() => read(id));
  if (!up) return null;
  const close = () => { try { sessionStorage.removeItem(ABILITY_UP_KEY); } catch { /* ignore */ } setUp(null); };
  const [o0, o1] = up.overall;
  const bests = up.bests || [], again = up.retest || [];
  return (
    <div className="card col" style={{ gap: 12, border: '1px solid var(--accent-border)', background: 'var(--accent-bg)' }}>
      <div className="between">
        <span className="display" style={{ fontSize: 22, letterSpacing: 1 }}>{bests.length ? 'NEW BEST' : 'ABILITY UP'}</span>
        <button type="button" className="btn btn-ghost" style={{ minHeight: 32 }} onClick={close} aria-label="Close">Close</button>
      </div>
      {bests.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          {bests.map((b) => (
            <div key={b.name} className="between">
              <span style={{ fontWeight: 800 }}>{b.name}</span>
              <span className="num"><span className="muted">{b.prev} → </span><b style={{ fontSize: 20 }}>{b.now}</b><span className="muted" style={{ fontSize: 12 }}>lb</span><span style={{ color: 'var(--accent-text)', fontWeight: 800, marginLeft: 8 }}>+{b.now - b.prev}</span></span>
            </div>
          ))}
          <span className="small muted">최고 무게를 갱신했어요.</span>
        </div>
      )}
      {again.map((r) => (
        <div key={r.name} className="col" style={{ gap: 2, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
          <span style={{ fontWeight: 800 }}>{r.name} 1RM 다시 재볼 때예요</span>
          <span className="small muted">오늘 든 무게로 보면 1RM이 약 <b style={{ color: 'var(--text)' }}>{r.est}lb</b>. 지금 기록된 1RM은 {r.one}lb예요.</span>
        </div>
      ))}
      {up.rows.length > 0 && (
        <div className="col" style={{ gap: 6, borderTop: bests.length || again.length ? '1px solid var(--line)' : undefined, paddingTop: bests.length || again.length ? 10 : 0 }}>
          {(bests.length > 0 || again.length > 0) && <span className="display" style={{ fontSize: 16, letterSpacing: 1, color: 'var(--muted)' }}>ABILITY UP</span>}
          {up.rows.map((r) => (
            <div key={r.d} className="between">
              <span style={{ fontWeight: 700 }}>{axisName(r.d)}</span>
              <span className="num">
                <span className="muted">{r.from ?? '—'} → </span>
                <b style={{ fontSize: 18 }}>{r.to}</b>
                <span style={{ color: 'var(--accent-text)', fontWeight: 800, marginLeft: 8 }}>{r.from === null ? 'NEW' : '+' + (r.to - r.from)}</span>
              </span>
            </div>
          ))}
          {o1 !== null && o0 !== o1 && <span className="small muted">OVERALL {o0 ?? '—'} → <b style={{ color: 'var(--text)' }}>{o1}</b></span>}
        </div>
      )}
      <a href="#/settings" className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>내 능력·1RM 보기 ›</a>
    </div>
  );
}
