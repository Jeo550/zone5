import { useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession } from '../App';
import { analyze, DOMAIN_DESC, type Domain } from '../lib/analysis';

function Radar({ data, sel, onSel }: { data: { d: Domain; score: number | null }[]; sel: Domain | null; onSel: (d: Domain) => void }) {
  const S = 300, C = S / 2, R = 104, n = data.length;
  const pt = (i: number, r: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const poly = (r: (i: number) => number) => data.map((_, i) => pt(i, r(i)).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" style={{ maxWidth: 340, alignSelf: 'center' }} role="img" aria-label={'영역별 점수: ' + data.map((x) => `${x.d} ${x.score ?? '없음'}`).join(', ')}>
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={poly(() => R * k)} fill="none" stroke="var(--line2)" />)}
      {data.map((_, i) => { const [x, y] = pt(i, R); return <line key={i} x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" />; })}
      <polygon points={poly((i) => (R * (data[i].score ?? 0)) / 100)} fill="rgba(122,31,43,0.45)" stroke="var(--accent-line)" strokeWidth="2" strokeLinejoin="round" />
      {data.map((x, i) => { const [px, py] = pt(i, (R * (x.score ?? 0)) / 100); return <circle key={i} cx={px} cy={py} r={sel === x.d ? 5 : 3} fill={sel === x.d ? 'var(--text)' : 'var(--accent-line)'} />; })}
      {data.map((x, i) => {
        const [lx, ly] = pt(i, R + 26);
        return (
          <g key={x.d} onClick={() => onSel(x.d)} style={{ cursor: 'pointer' }}>
            <rect x={lx - 34} y={ly - 18} width="68" height="36" fill="transparent" />
            <text x={lx} y={ly - 2} textAnchor="middle" fontSize="13" fontWeight="700" fill={sel === x.d ? 'var(--accent-text)' : 'var(--text)'}>{x.d}</text>
            <text x={lx} y={ly + 13} textAnchor="middle" fontSize="12" fill="var(--muted)" fontFamily="var(--num)">{x.score ?? '—'}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function AthleteCard() {
  const { profile } = useSession();
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const [sel, setSel] = useState<Domain | null>(null);
  const a = analyze(ws, profile.gender);
  const cur = sel ? a.domains.find((x) => x.d === sel)! : null;

  return (
    <section className="col" style={{ gap: 12 }}>
      <div className="card col" style={{ gap: 6, border: '1px solid var(--accent-border)', background: 'var(--accent-bg)' }}>
        <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>내 선수 성향</span>
        <span className="col" style={{ gap: 2 }}><span style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.2 }}>{a.type.name}</span><span className="display" style={{ fontSize: 15, color: 'var(--muted)', letterSpacing: 1 }}>{a.type.en.toUpperCase()}</span></span>
        <span className="small" style={{ color: 'var(--text2)', lineHeight: 1.5 }}>{a.type.desc}</span>
        {a.tags.length > 0 && <div className="chips" style={{ marginTop: 4 }}>{a.tags.map((t) => <span key={t} className="tag">#{t}</span>)}</div>}
      </div>

      <div className="card col" style={{ gap: 8 }}>
        <div className="between"><h2 className="h2">강점·약점</h2>{a.overall !== null && <span className="small muted">종합 <b className="num" style={{ color: 'var(--text)', fontSize: 18 }}>{a.overall}</b></span>}</div>
        <Radar data={a.domains} sel={sel} onSel={(d) => setSel(sel === d ? null : d)} />
        {(a.strong || a.weak) && <span className="small muted" style={{ textAlign: 'center' }}>{a.strong && <>강점 <b style={{ color: 'var(--text)' }}>{a.strong}</b></>}{a.strong && a.weak && ' · '}{a.weak && <>보완 <b style={{ color: 'var(--accent-text)' }}>{a.weak}</b></>}</span>}
        <div className="col" style={{ gap: 0 }}>
          {a.domains.map((x) => (
            <button key={x.d} type="button" className="toggle-row" aria-expanded={sel === x.d} onClick={() => setSel(sel === x.d ? null : x.d)} style={{ minHeight: 46 }}>
              <span style={{ fontWeight: 700, width: 70, textAlign: 'left', color: sel === x.d ? 'var(--accent-text)' : 'var(--text)' }}>{x.d}</span>
              <span style={{ flex: 1, height: 6, background: 'var(--line)', borderRadius: 3, margin: '0 10px', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: (x.score ?? 0) + '%', background: x.d === a.weak ? 'var(--accent-line)' : 'var(--text2)' }} /></span>
              <span className="num" style={{ width: 30, textAlign: 'right' }}>{x.score ?? '—'}</span>
            </button>
          ))}
        </div>
        {cur && (
          <div className="col" style={{ gap: 6, paddingTop: 6 }}>
            <span className="small muted">{DOMAIN_DESC[cur.d]}</span>
            {cur.items.length === 0 ? <span className="small muted">이 영역 동작 기록이 아직 없어요.</span> : cur.items.map((it, i) => {
              const strong = i === 0 && cur.items.length > 1, weak = i === cur.items.length - 1 && cur.items.length > 1;
              return (
                <div key={it.key} className="col" style={{ gap: 3 }}>
                  <div className="between"><span className="small" style={{ fontWeight: 700 }}>{it.name}{strong && <span className="tag" style={{ marginLeft: 6 }}>센 동작</span>}{weak && <span className="pr" style={{ marginLeft: 6 }}>약한 동작</span>}</span><span className="num small">{it.score}</span></div>
                  <span style={{ height: 4, background: 'var(--line)', borderRadius: 2, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: it.score + '%', background: weak ? 'var(--accent-line)' : 'var(--text2)' }} /></span>
                  <span className="small muted" style={{ fontSize: 11 }}>{it.note}</span>
                </div>
              );
            })}
          </div>
        )}
        <span className="small muted" style={{ fontSize: 11, lineHeight: 1.5 }}>기록에 적은 무게·개수·벤치마크·하이록스 구간을 일반적인 상위권 기준과 비교한 대략적인 점수예요. 기록이 쌓일수록 정확해져요.</span>
      </div>
    </section>
  );
}
