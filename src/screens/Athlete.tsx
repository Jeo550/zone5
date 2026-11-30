import { FEATURES } from '../lib/features';
import { bestOne, groupLifts, isLoadMove, retests, wodLoadSeries } from '../lib/lifts';
import { findMove } from '../lib/movements';
import { LiftChart } from '../Chart';
import { go } from '../App';
import { useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession } from '../App';
import { analyze, DOMAIN_DESC, type Domain } from '../lib/analysis';
import { avgDomainScores, bandIdx, beatPct, fmtVal, METRICS, myBests, quantOf, SOURCES, type Metric, type Quant } from '../lib/norms';

function Radar({ data, sel, onSel, avg }: { data: { d: Domain; score: number | null }[]; sel: Domain | null; onSel: (d: Domain) => void; avg?: Record<string, number> }) {
  const S = 300, C = S / 2, R = 104, n = data.length;
  const pt = (i: number, r: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const poly = (r: (i: number) => number) => data.map((_, i) => pt(i, r(i)).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${S} ${S}`} width="100%" style={{ maxWidth: 340, alignSelf: 'center' }} role="img" aria-label={'영역별 점수: ' + data.map((x) => `${x.d} ${x.score ?? '없음'}`).join(', ')}>
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={poly(() => R * k)} fill="none" stroke="var(--line2)" />)}
      {data.map((_, i) => { const [x, y] = pt(i, R); return <line key={i} x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" />; })}
      {avg && <polygon points={poly((i) => (R * (avg[data[i].d] || 0)) / 100)} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 4" />}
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
  const [openLift, setOpenLift] = useState<string | null>(null);
  const a = analyze(ws, profile.gender);
  const cur = sel ? a.domains.find((x) => x.d === sel)! : null;
  const avg = avgDomainScores(profile);
  const band = bandIdx(profile);

  return (
    <section className="col" style={{ gap: 12 }}>
      <div className="card col" style={{ gap: 6, border: '1px solid var(--accent-border)', background: 'var(--accent-bg)' }}>
        <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>ATHLETE TYPE</span>
        <span className="col" style={{ gap: 2 }}><span style={{ fontSize: 26, fontWeight: 900, lineHeight: 1.2 }}>{a.type.name}</span><span className="display" style={{ fontSize: 15, color: 'var(--muted)', letterSpacing: 1 }}>{a.type.en.toUpperCase()}</span></span>
        <span className="small" style={{ color: 'var(--text2)', lineHeight: 1.5 }}>{a.type.desc}</span>
        {a.tags.length > 0 && <div className="chips" style={{ marginTop: 4 }}>{a.tags.map((t) => <span key={t} className="tag">#{t}</span>)}</div>}
      </div>

      <div className="card col" style={{ gap: 8 }}>
        <div className="between"><h2 className="h2">STRENGTHS</h2>{a.overall !== null && <span className="small muted">OVERALL <b className="num" style={{ color: 'var(--text)', fontSize: 18 }}>{a.overall}</b></span>}</div>
        <Radar data={a.domains} sel={sel} onSel={(d) => setSel(sel === d ? null : d)} avg={FEATURES.averages ? avg : undefined} />
        {FEATURES.averages && <span className="small muted" style={{ textAlign: 'center', fontSize: 11 }}><span style={{ color: 'var(--accent-line)' }}>■</span> 나 · <span style={{ letterSpacing: -1 }}>- - -</span> {band.label} 평균</span>}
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
              const lift = (cur.d === '근력' || cur.d === '역도') && isLoadMove(it.key);
              return (
                <div key={it.key} className="col" style={{ gap: 3, cursor: lift ? 'pointer' : undefined }} role={lift ? 'button' : undefined} tabIndex={lift ? 0 : undefined} aria-expanded={lift ? openLift === it.key : undefined} onClick={lift ? () => setOpenLift(openLift === it.key ? null : it.key) : undefined}>
                  <div className="between"><span className="small" style={{ fontWeight: 700 }}>{findMove(it.key)?.en || it.name}{strong && <span className="tag" style={{ marginLeft: 6 }}>센 동작</span>}{weak && <span className="pr" style={{ marginLeft: 6 }}>약한 동작</span>}</span><span className="num small">{it.score}</span></div>
                  <span style={{ height: 4, background: 'var(--line)', borderRadius: 2, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: it.score + '%', background: weak ? 'var(--accent-line)' : 'var(--text2)' }} /></span>
                  <span className="small muted" style={{ fontSize: 11 }}>{it.note}</span>
                  {lift && <span className="small" style={{ fontSize: 11, color: 'var(--accent-text)', fontWeight: 700 }}>{openLift === it.key ? '닫기' : '성장 그래프 보기 ›'}</span>}
                  {lift && openLift === it.key && <LiftGrowth ws={ws} k={it.key} />}
                </div>
              );
            })}
          </div>
        )}
        <span className="small muted" style={{ fontSize: 11, lineHeight: 1.5 }}>기록에 적은 무게·개수·와드 시간과 라운드·벤치마크{FEATURES.hyrox ? '·하이록스 구간' : ''}을 일반적인 상위권 기준과 비교한 대략적인 점수예요. 기록이 쌓일수록 정확해져요.</span>
      </div>

      <OneRmCard ws={ws} />
      {FEATURES.averages && <CompareCard ws={ws} />}
    </section>
  );
}

// 평균 분포 막대: 오른쪽일수록 잘하는 쪽. 10~90% 범위, 25~75% 진하게, 가운데 선 = 평균(중앙값)
function DistBar({ m, q, mine }: { m: Metric; q: Quant; mine?: number }) {
  const vals = [q[0], q[4], ...(mine !== undefined ? [mine] : [])];
  let lo = Math.min(...vals), hi = Math.max(...vals);
  const pad = (hi - lo) * 0.08; lo -= pad; hi += pad;
  const x = (v: number) => { const t = (v - lo) / (hi - lo || 1); return (m.lower ? 1 - t : t) * 100; };
  const seg = (a: number, b: number) => { const l = Math.min(x(a), x(b)), r = Math.max(x(a), x(b)); return { left: l + '%', width: r - l + '%' }; };
  return (
    <div style={{ position: 'relative', height: 26, margin: '4px 0 2px' }}>
      <span style={{ position: 'absolute', top: 10, height: 6, borderRadius: 3, background: 'var(--line)', ...seg(q[0], q[4]) }} />
      <span style={{ position: 'absolute', top: 10, height: 6, background: 'var(--line2)', ...seg(q[1], q[3]) }} />
      <span style={{ position: 'absolute', top: 5, width: 2, height: 16, marginLeft: -1, background: 'var(--text2)', left: x(q[2]) + '%' }} />
      {mine !== undefined && <span style={{ position: 'absolute', top: 6, width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: 'var(--accent-line)', border: '2px solid var(--text)', left: x(mine) + '%' }} />}
    </div>
  );
}

function CompareCard({ ws }: { ws: Workout[] }) {
  const { profile } = useSession();
  const [src, setSrc] = useState(false);
  const band = bandIdx(profile);
  const best = myBests(ws);
  const rows = METRICS.map((m) => ({ m, q: quantOf(m.key, profile), mine: best[m.key] })).filter((r) => r.q) as { m: Metric; q: Quant; mine?: number }[];
  rows.sort((a, b) => Number(b.mine !== undefined) - Number(a.mine !== undefined));
  return (
    <div className="card col" style={{ gap: 10 }}>
      <div className="col" style={{ gap: 2 }}>
        <h2 className="h2">평균과 비교</h2>
        <span className="small muted">{band.label} · 운동하는 사람 기준</span>
        {band.guessed && <span className="small" style={{ color: 'var(--accent-text)' }}>{!profile.birthYear && !profile.weight ? '출생연도와 체중' : !profile.birthYear ? '출생연도' : '체중'}을 넣으면 내 그룹과 정확히 비교해요 (위 수정)</span>}
      </div>
      {rows.map(({ m, q, mine }) => {
        const beat = mine !== undefined ? Math.round(beatPct(mine, q, m.lower)) : null;
        const d = mine !== undefined ? (m.lower ? q[2] - mine : mine - q[2]) : 0;
        const good = d >= 0;
        return (
          <div key={m.key} className="col" style={{ gap: 0 }}>
            <div className="between">
              <span className="small" style={{ fontWeight: 700 }}>{m.name}</span>
              {beat !== null ? <span className="small" style={{ fontWeight: 700, color: good ? 'var(--text)' : 'var(--accent-text)' }}>상위 {Math.max(1, 100 - beat)}%</span> : <span className="small muted">기록 없음</span>}
            </div>
            <DistBar m={m} q={q} mine={mine} />
            <div className="between small muted" style={{ fontSize: 11 }}>
              <span>평균 <b className="num" style={{ color: 'var(--text2)' }}>{fmtVal(m, q[2])}</b> · 상위 10% {fmtVal(m, m.lower ? q[0] : q[4])}</span>
              {mine !== undefined && <span>나 <b className="num" style={{ color: 'var(--text)' }}>{fmtVal(m, mine)}</b> {Math.abs(d) < 1 ? '(평균)' : <>({good ? '+' : '−'}{m.unit === 'sec' ? fmtVal(m, Math.abs(d)) : Math.round(Math.abs(d)) + 'lb'})</>}</span>}
            </div>
          </div>
        );
      })}
      <span className="small muted" style={{ fontSize: 11, lineHeight: 1.5 }}>막대는 오른쪽일수록 잘하는 쪽이에요. 옅은 구간은 상위 10~90%, 진한 구간은 25~75%, 세로선은 평균(중앙값)이에요. 1RM은 근력 기록, Fran·Grace·Helen은 Rx 기록{FEATURES.hyrox ? ', 하이록스는 레이스 기록' : ''}에서 가져와요. 3RM·5RM은 1RM으로 환산해요.</span>
      <button type="button" className="toggle-row" aria-expanded={src} onClick={() => setSrc(!src)} style={{ minHeight: 36 }}><span className="small">자료 출처</span><span className="small muted">{src ? '닫기' : '보기'}</span></button>
      {src && <div className="col small muted" style={{ gap: 6, fontSize: 11, lineHeight: 1.5 }}>
        <span><b style={{ color: 'var(--text2)' }}>스쿼트·데드·클린앤저크·스내치·Fran·Grace·Helen</b>: {SOURCES.cf}</span>
        <span><b style={{ color: 'var(--text2)' }}>벤치·스트릭트 프레스·프론트 스쿼트</b>: {SOURCES.sl}</span>
        {FEATURES.hyrox && <span><b style={{ color: 'var(--text2)' }}>하이록스</b>: {SOURCES.hx}</span>}
      </div>}
    </div>
  );
}

// 동작을 누르면: 와드에서 든 무게 성장 그래프 + 1RM은 따로
function LiftGrowth({ ws, k }: { ws: Workout[]; k: string }) {
  const pts = wodLoadSeries(ws, k);
  const one = bestOne(groupLifts(ws).get(k));
  return (
    <div className="col" style={{ gap: 6, padding: '6px 0 8px' }} onClick={(e) => e.stopPropagation()}>
      <div className="between">
        <span className="small muted">WOD LOADS</span>
        <span className="small">1RM <b className="num" style={{ fontSize: 16 }}>{one ? one.v : '—'}</b>{one && <span className="muted">lb{one.est ? ' (추정)' : ''}</span>}</span>
      </div>
      {pts.length ? <LiftChart pts={pts} height={150} /> : <span className="small muted">와드에서 이 동작을 무게와 함께 기록하면 그래프가 그려져요.</span>}
      {pts.length === 1 && <span className="small muted">한 번 더 기록하면 선이 그려져요.</span>}
    </div>
  );
}

// 강점·약점 아래: 동작별 1RM
function OneRmCard({ ws }: { ws: Workout[] }) {
  const lifts = [...groupLifts(ws).values()].map((l) => ({ l, b: bestOne(l) })).filter((x) => x.b).sort((a, b) => b.b!.v - a.b!.v);
  // 와드에서 든 무게로 추정한 1RM이 기록보다 크면 다시 재보기 표시
  const lastOne = (k: string) => groupLifts(ws).get(k)?.recs.filter((r) => r.rm === 1).map((r) => r.date).sort().pop() || '';
  const hint = (k: string) => ws.some((w) => w.format !== '근력' && w.date >= lastOne(k) && retests(ws, w).some((r) => r.key === k));
  return (
    <div className="card col" style={{ gap: 8 }}>
      <div className="between"><h2 className="h2">1RM</h2><button type="button" className="small" style={{ background: 'none', border: 'none', padding: 0, color: 'var(--accent-text)', fontWeight: 700 }} onClick={() => go('crossfit')}>기록하기 ›</button></div>
      {lifts.length === 0 ? <span className="small muted">아직 1RM 기록이 없어요. 크로스핏 화면의 1RM · 무게 기록에서 넣어 보세요.</span> : (
        <div className="col" style={{ gap: 0 }}>
          {lifts.map(({ l, b }) => (
            <div key={l.key} className="between" style={{ minHeight: 44, borderBottom: '1px solid var(--line)' }}>
              <span className="col" style={{ gap: 0 }}>
                <span style={{ fontWeight: 700 }}>{findMove(l.key)?.en || l.name}</span>
                {!b!.est && hint(l.key) && <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 700, fontSize: 11 }}>1RM이 늘었을 것 같아요. 다시 재보세요</span>}
              </span>
              <span className="num"><b style={{ fontSize: 20 }}>{b!.v}</b><span className="muted" style={{ fontSize: 12 }}>lb{b!.est ? ' 추정' : ''}</span></span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
