import { useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useSession, go } from '../App';
import { findMove, searchMoves } from '../lib/movements';
import { labelDate, today } from '../lib/util';
import { LiftChart } from '../Chart';

// 크로스핏에서 자주 재는 1RM 동작 (기록이 없어도 목록에 보여요)
const PRESET = ['back-squat', 'front-squat', 'deadlift', 'clean', 'clean-jerk', 'snatch', 'bench-press', 'strict-press', 'push-press', 'push-jerk', 'power-clean', 'power-snatch', 'overhead-squat', 'thruster'];
const RMS = [1, 3, 5, 0];
const rmLabel = (r: number) => (r ? `${r}RM` : '세트 최고');
const epley = (v: number, r: number) => (r > 1 ? v * (1 + r / 30) : v);

interface Lift { key: string; name: string; recs: { w: Workout; date: string; rm: number; v: number }[] }

const numOf = (s: string) => { const m = s.match(/[\d.]+/); return m ? Number(m[0]) : 0; };

function groupLifts(ws: Workout[]): Map<string, Lift> {
  const map = new Map<string, Lift>();
  for (const w of ws) {
    if (w.sport !== 'crossfit' || w.format !== '근력' || !w.result) continue;
    const v = numOf(w.result); if (!v) continue;
    const mk = w.moves[0]?.key;
    const key = mk && findMove(mk) ? mk : 'n:' + w.name.replace(/\s*\d+RM$/i, '').trim().toLowerCase();
    const name = (mk && findMove(mk)?.ko) || w.moves[0]?.name || w.name.replace(/\s*\d+RM$/i, '').trim();
    if (!map.has(key)) map.set(key, { key, name, recs: [] });
    map.get(key)!.recs.push({ w, date: w.date, rm: w.rm || 0, v });
  }
  for (const l of map.values()) l.recs.sort((a, b) => (a.date + a.w.createdAt).localeCompare(b.date + b.w.createdAt));
  return map;
}

// 대표 1RM: 실제 1RM 최고, 없으면 3RM·5RM으로 추정
function bestOne(l?: Lift): { v: number; est: boolean } | null {
  if (!l) return null;
  const one = l.recs.filter((r) => r.rm === 1);
  if (one.length) return { v: Math.max(...one.map((r) => r.v)), est: false };
  const est = l.recs.filter((r) => r.rm > 1);
  if (est.length) return { v: Math.round(Math.max(...est.map((r) => epley(r.v, r.rm)))), est: true };
  return null;
}

export function LiftSection({ ws }: { ws: Workout[] }) {
  const lifts = groupLifts(ws);
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [q, setQ] = useState('');
  const [extra, setExtra] = useState<string[]>([]);

  const recorded = [...lifts.values()].sort((a, b) => b.recs[b.recs.length - 1].date.localeCompare(a.recs[a.recs.length - 1].date)).map((l) => l.key);
  const rest = [...extra, ...PRESET].filter((k, i, a) => !lifts.has(k) && a.indexOf(k) === i);
  const keys = [...recorded, ...(showAll ? rest : rest.slice(0, Math.max(extra.length, 6 - recorded.length)))];
  const hits = q ? searchMoves(q, 8).filter((m) => m.kind === 'w') : [];

  const pick = (k: string) => { if (!lifts.has(k)) setExtra((e) => [k, ...e.filter((x) => x !== k)]); setOpen(k); setQ(''); };

  return (
    <section className="col" style={{ gap: 8 }}>
      <div className="between"><h2 className="h2">1RM · 무게 기록</h2><span className="small muted">{lifts.size}개 동작</span></div>
      <div className="card" style={{ padding: 0 }}>
        {keys.map((k) => {
          const l = lifts.get(k); const b = bestOne(l); const isOpen = open === k;
          const name = l?.name || findMove(k)?.ko || k;
          const first = l?.recs.find((r) => r.rm === 1), up = b && !b.est && first && b.v > first.v ? b.v - first.v : 0;
          return (
            <div key={k} style={{ borderBottom: '1px solid var(--line)' }}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : k)} style={{ width: '100%', background: 'transparent', border: 'none', padding: '12px 16px', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10, minHeight: 56 }}>
                <span className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                  <span style={{ fontWeight: 900 }}>{name}</span>
                  <span className="small muted">{l ? `${l.recs.length}번 기록${up ? ` · 처음보다 +${up}lb` : ''}` : '기록 없음 · 눌러서 추가'}</span>
                </span>
                <span className="col" style={{ gap: 0, alignItems: 'flex-end' }}>
                  <span className="num" style={{ fontSize: 20, color: b ? 'var(--text)' : 'var(--faint)' }}>{b ? <>{b.v}<span style={{ fontSize: 12, color: 'var(--muted)' }}>lb</span></> : '—'}</span>
                  {b && <span style={{ fontSize: 11, color: b.est ? 'var(--muted)' : 'var(--accent-text)', fontWeight: 700 }}>{b.est ? '추정 1RM' : '1RM'}</span>}
                </span>
              </button>
              {isOpen && <LiftDetail k={k} name={name} lift={l} />}
            </div>
          );
        })}
        {!showAll && rest.length > keys.length - recorded.length && <button type="button" className="btn btn-ghost" style={{ width: '100%' }} onClick={() => setShowAll(true)}>동작 더 보기</button>}
        <div className="col" style={{ padding: '10px 16px 14px', gap: 6 }}>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="다른 동작 찾기 (예: ㅅㄹ, 스러스터)" aria-label="다른 동작 찾기" />
          {hits.length > 0 && <div className="chips">{hits.map((m) => <button key={m.key} type="button" className="chip" onClick={() => pick(m.key)}>{m.ko}</button>)}</div>}
          {q && !hits.length && <span className="small muted">무게를 드는 동작 중에 찾지 못했어요.</span>}
        </div>
      </div>
    </section>
  );
}

function LiftDetail({ k, name, lift }: { k: string; name: string; lift?: Lift }) {
  const { profile, toast } = useSession();
  const have = RMS.filter((r) => lift?.recs.some((x) => x.rm === r));
  const [tab, setTab] = useState<number>(have.includes(1) || !have.length ? 1 : have[0]);
  const [kg, setKg] = useState('');
  const [rm, setRm] = useState(tab || 1);
  const [day, setDay] = useState(today());
  const [saving, setSaving] = useState(false);

  const recs = lift?.recs.filter((r) => r.rm === tab) || [];
  // 같은 날 여러 번이면 그날 최고만
  const byDay = new Map<string, number>();
  for (const r of recs) byDay.set(r.date, Math.max(byDay.get(r.date) || 0, r.v));
  const pts = [...byDay].map(([date, v]) => ({ date, v })).sort((a, b) => a.date.localeCompare(b.date));
  const best = pts.length ? Math.max(...pts.map((p) => p.v)) : 0;
  const one = bestOne(lift);

  const save = async () => {
    const v = Number(kg);
    if (!v || saving) { if (!v) toast('무게를 넣어 주세요'); return; }
    setSaving(true);
    const prev = lift?.recs.filter((r) => r.rm === rm) || [];
    const pr = prev.length > 0 && prev.every((r) => v > r.v);
    const def = findMove(k);
    const w: Workout = {
      profileId: profile.id!, date: day, sport: 'crossfit', format: '근력', name: `${name} ${rm}RM`, result: String(v), rm,
      rx: true, moves: def ? [{ key: def.key, name: def.ko, kind: 'w', amount: String(rm), kg: String(v) }] : [], tags: [], good: '', bad: '', next: '', pr, createdAt: Date.now()
    };
    await db.workouts.add(w);
    setKg(''); setSaving(false); setTab(rm);
    toast(pr ? `새 ${rm}RM PR이에요! 🔥` : '저장했어요');
  };

  return (
    <div className="col" style={{ gap: 12, padding: '0 16px 16px' }}>
      {have.length > 1 && (
        <div className="seg" role="group" aria-label="RM 고르기">
          {have.map((r) => <button key={r} type="button" aria-pressed={tab === r} onClick={() => { setTab(r); if (r) setRm(r); }}>{rmLabel(r)}</button>)}
        </div>
      )}
      <LiftChart pts={pts} />
      {pts.length > 0 && (
        <div className="grid3">
          <div className="stat"><span>최고 {rmLabel(tab)}</span><span>{best}</span></div>
          <div className="stat"><span>처음보다</span><span style={{ color: best > pts[0].v ? 'var(--accent-text)' : undefined }}>{best > pts[0].v ? '+' : ''}{best - pts[0].v}</span></div>
          <div className="stat"><span>기록</span><span>{recs.length}번</span></div>
        </div>
      )}
      {pts.length === 1 && <span className="small muted">한 번 더 기록하면 선이 그려져요.</span>}

      {one && (
        <div className="col" style={{ gap: 6 }}>
          <span className="small muted">1RM {one.v}lb{one.est ? ' (추정)' : ''} 기준 퍼센트</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 4 }}>
            {[50, 60, 70, 80, 90].map((p) => (
              <div key={p} style={{ background: 'var(--bg2)', border: '1px solid var(--line)', borderRadius: 10, padding: '6px 0', textAlign: 'center' }}>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>{p}%</div>
                <div className="num" style={{ fontSize: 15 }}>{Math.round((one.v * p) / 100)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card-accent col" style={{ gap: 10 }}>
        <span style={{ fontWeight: 900 }}>새 기록 넣기</span>
        <div className="chips" role="group" aria-label="몇 RM">
          {[1, 3, 5].map((r) => <button key={r} type="button" className="chip" aria-pressed={rm === r} onClick={() => setRm(r)}>{r}RM</button>)}
        </div>
        <div className="grid2">
          <label className="label">무게 (lb)<input className="num" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value.replace(/[^\d.]/g, ''))} placeholder="예: 225" style={{ fontSize: 20 }} /></label>
          <label className="label">날짜<input type="date" value={day} max={today()} onChange={(e) => setDay(e.target.value || today())} /></label>
        </div>
        <button type="button" className="btn btn-primary" onClick={save} disabled={saving}>저장하기</button>
      </div>

      {recs.length > 0 && (
        <div className="col" style={{ gap: 0 }}>
          {[...recs].reverse().slice(0, 6).map((r) => (
            <button key={r.w.id} type="button" onClick={() => go('history?d=' + r.date)} style={{ background: 'transparent', border: 'none', borderTop: '1px solid var(--line)', padding: '10px 0', display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', minHeight: 44 }}>
              <span className="small muted" style={{ flex: 1 }}>{labelDate(r.date)}</span>
              {r.v === best && <span className="pr">PR</span>}
              <span className="num">{r.v}lb</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
