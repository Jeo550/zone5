import { useEffect, useState } from 'react';
import { db, type Workout } from './lib/db';
import { useSession } from './App';
import { autoAttach, clock, healthConnected, healthSupported, maxHrOf, mmss, pickSession, readSession, sessionsOn, type HealthData, type Session } from './lib/health';

// 기록 요약 화면의 HEART RATE 카드 (헬스 커넥트). 플레이 스토어 앱에서만 보인다.
export function HeartCard({ workout: w }: { workout: Workout }) {
  const { profile, toast } = useSession();
  const [h, setH] = useState<HealthData | undefined>(w.health);
  const [state, setState] = useState<'idle' | 'busy' | 'none'>('idle');
  const [pick, setPick] = useState<Session[] | null>(null);
  useEffect(() => setH(w.health), [w.health]);

  useEffect(() => {
    if (w.health || w.healthOff || !healthConnected()) return;
    let off = false;
    setState('busy');
    autoAttach(w, profile).then((r) => { if (off) return; if (r) { setH(r); setState('idle'); } else setState('none'); }).catch(() => { if (!off) setState('none'); });
    return () => { off = true; };
  }, [w.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!healthSupported()) return null;
  if (!healthConnected()) {
    return (
      <a href="#/connect" className="card between" style={{ textDecoration: 'none' }}>
        <span className="col" style={{ gap: 2 }}><span className="h2">Heart Rate</span><span className="small muted">워치 심박·칼로리를 기록에 붙이려면 연결하세요</span></span>
        <span className="small" style={{ fontWeight: 600, letterSpacing: '0.08em' }}>CONNECT ›</span>
      </a>
    );
  }

  const find = async () => {
    setState('busy');
    try {
      const list = await sessionsOn(w.date);
      if (!list.length) { setState('none'); setPick(null); toast('그날 워치 운동이 아직 없어요. 워치를 폰과 동기화한 뒤 다시 찾아 주세요'); return; }
      setPick(list); setState('idle');
    } catch (e) { setState('idle'); toast((e as Error).message || '워치 기록을 읽지 못했어요'); }
  };
  const choose = async (x: Session) => {
    setState('busy');
    try { const r = await readSession(x, maxHrOf(profile)); await db.workouts.update(w.id!, { health: r, healthOff: false }); setH(r); setPick(null); }
    catch (e) { toast((e as Error).message || '심박을 읽지 못했어요'); }
    setState('idle');
  };
  const detach = async () => { await db.workouts.update(w.id!, { health: undefined, healthOff: true }); setH(undefined); setPick(null); setState('none'); toast('워치 기록을 뗐어요'); };

  if (pick) {
    const auto = pickSession(pick, w);
    return (
      <section className="card col" style={{ gap: 0 }}>
        <div className="between" style={{ marginBottom: 8 }}><span className="h2">워치 운동 고르기</span><button type="button" className="btn btn-ghost" style={{ minHeight: 32 }} onClick={() => setPick(null)}>닫기</button></div>
        {pick.map((x) => (
          <button key={x.id || x.start} type="button" className="toggle-row" disabled={state === 'busy'} onClick={() => choose(x)}>
            <span className="col" style={{ gap: 2, alignItems: 'flex-start' }}>
              <span className="num">{clock(x.start)}–{clock(x.end)} · {x.min}분{x.kcal ? ` · ${x.kcal}kcal` : ''}</span>
              <span className="small muted">{[x.dev, x.src].filter(Boolean).join(' · ')}{auto === x ? ' · 추천' : ''}</span>
            </span>
            <span className="small muted">{h?.start === x.start ? '선택됨' : '›'}</span>
          </button>
        ))}
        {h && <button type="button" className="btn btn-ghost" onClick={detach}>워치 기록 떼기</button>}
      </section>
    );
  }

  if (!h) {
    return (
      <section className="card col" style={{ gap: 10 }}>
        <span className="h2">Heart Rate</span>
        <span className="small muted">{state === 'busy' ? '워치 기록을 찾는 중…' : w.healthOff ? '워치 기록을 뗐어요.' : '이 와드와 같은 날 워치 운동을 아직 못 찾았어요. 워치를 폰과 동기화한 뒤 다시 찾아 주세요.'}</span>
        <button type="button" className="btn" disabled={state === 'busy'} onClick={find}>Find Watch Workout</button>
      </section>
    );
  }

  const zones = h.zones || [];
  const zTotal = zones.reduce((a, b) => a + b, 0) || 1;
  const stats: [string, string, boolean?][] = [['AVG', h.avg ? String(h.avg) : '–'], ['MAX', h.max ? String(h.max) : '–'], ['KCAL', h.kcal ? String(h.kcal) : '–'], ['ZONE 5', zones[4] ? mmss(zones[4]) : '0:00', true]];
  return (
    <section className="card col" style={{ gap: 14 }}>
      <div className="between"><span className="h2" style={{ color: 'var(--text)' }}>Heart Rate</span><span className="h2">{clock(h.start)}–{clock(h.end)}</span></div>
      <div className="hr-stats">
        {stats.map(([l, v, hot]) => <div key={l} className="stat"><span>{l}</span><span style={hot && zones[4] ? { color: 'var(--accent-text)' } : undefined}>{v}</span></div>)}
      </div>
      {h.curve && h.curve.length > 1 && <HrCurve curve={h.curve} maxHr={h.maxHr} />}
      {zones.some((z) => z > 0) && (
        <div className="col" style={{ gap: 6 }}>
          {[4, 3, 2, 1, 0].filter((i) => zones[i] > 0 || i >= 2).map((i) => (
            <div key={i} className="hr-zone" data-hot={i === 4 || undefined}>
              <span>Z{i + 1}</span>
              <span className="hr-bar"><span style={{ width: `${Math.round((zones[i] / zTotal) * 100)}%` }} /></span>
              <span className="num">{mmss(zones[i])}</span>
            </div>
          ))}
        </div>
      )}
      <div className="between small muted">
        <span>{[h.dev, h.src].filter(Boolean).join(' · ')} · 최대 심박 {h.maxHr}</span>
        <button type="button" className="btn btn-ghost" style={{ minHeight: 32, padding: '0 2px', color: 'var(--text2)', letterSpacing: '0.08em', fontSize: 12 }} disabled={state === 'busy'} onClick={find}>CHANGE</button>
      </div>
    </section>
  );
}

export function HrCurve({ curve, maxHr, height = 84 }: { curve: number[]; maxHr: number; height?: number }) {
  const W = 300, Hh = height;
  const lo = Math.min(...curve, Math.round(maxHr * 0.5)) - 5, hi = Math.max(...curve, maxHr) + 2;
  const y = (v: number) => Hh - ((v - lo) / (hi - lo)) * Hh;
  const z5 = y(maxHr * 0.9);
  const pts = curve.map((v, i) => `${((i / (curve.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${Hh}`} width="100%" height={Hh} preserveAspectRatio="none" role="img" aria-label="운동 중 심박 그래프">
      <rect x="0" y="0" width={W} height={Math.max(0, z5)} fill="var(--accent)" opacity="0.22" />
      <line x1="0" x2={W} y1={z5} y2={z5} stroke="var(--accent-line)" strokeDasharray="3 3" strokeWidth="1" vectorEffect="non-scaling-stroke" />
      <polyline points={pts} fill="none" stroke="var(--text)" strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
