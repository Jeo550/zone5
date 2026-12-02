import { FEATURES } from '../lib/features';
import { bestOne, groupLifts, isLoadMove, retests, wodLoadSeries } from '../lib/lifts';
import { findMove } from '../lib/movements';
import { BarChart, LiftChart, PaceChart } from '../Chart';
import { go } from '../App';
import { useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession } from '../App';
import { analyze, axisOfMove, DOMAIN_DESC, GROUPS, groupOf, type Domain, type Item } from '../lib/analysis';
import { allEfforts, amountText, mmss, MODALITIES, monthlyVolume, paceOf, type Effort } from '../lib/cardio';
import { LADDERS, ladderState } from '../lib/skills';
import { avgDomainScores, bandIdx, beatPct, fmtVal, METRICS, myBests, quantOf, SOURCES, type Metric, type Quant } from '../lib/norms';

const GROUP_FILL = ['rgba(230,228,224,0.06)', 'rgba(184,58,75,0.12)', 'rgba(150,150,150,0.04)'];
function Radar({ data, sel, onSel, avg }: { data: { d: Domain; score: number | null }[]; sel: Domain | null; onSel: (d: Domain) => void; avg?: Record<string, number> }) {
  const S = 300, C = S / 2, R = 100, n = data.length;
  const pt = (i: number, r: number) => { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const poly = (r: (i: number) => number) => data.map((_, i) => pt(i, r(i)).join(',')).join(' ');
  const inner = R * Math.cos(Math.PI / n);
  return (
    <svg viewBox={`-20 0 ${S + 40} ${S}`} width="100%" style={{ maxWidth: 360, alignSelf: 'center' }} role="img" aria-label={'영역별 점수: ' + data.map((x) => `${x.d} ${x.score ?? '없음'}`).join(', ')}>
      {data.map((x, i) => { const g = groupOf(x.d); if (g < 0 || i % 2 || data[i + 1] && groupOf(data[i + 1].d) !== g) return null; return <polygon key={'g' + i} points={`${C},${C} ${pt(i - 0.5, inner)} ${pt(i, R)} ${pt(i + 1, R)} ${pt(i + 1.5, inner)}`} fill={GROUP_FILL[g]} />; })}
      {[0.25, 0.5, 0.75, 1].map((k) => <polygon key={k} points={poly(() => R * k)} fill="none" stroke="var(--line2)" />)}
      {data.map((_, i) => { const [x, y] = pt(i, R); return <line key={i} x1={C} y1={C} x2={x} y2={y} stroke="var(--line)" />; })}
      {avg && <polygon points={poly((i) => (R * (avg[data[i].d] || 0)) / 100)} fill="none" stroke="var(--muted)" strokeWidth="1.5" strokeDasharray="4 4" />}
      <polygon points={poly((i) => (R * (data[i].score ?? 0)) / 100)} fill="rgba(122,31,43,0.45)" stroke="var(--accent-line)" strokeWidth="2" strokeLinejoin="round" />
      {data.map((x, i) => { const [px, py] = pt(i, (R * (x.score ?? 0)) / 100); return <circle key={i} cx={px} cy={py} r={sel === x.d ? 5 : 3} fill={sel === x.d ? 'var(--text)' : 'var(--accent-line)'} />; })}
      {data.map((x, i) => {
        const [lx, ly] = pt(i, R + 28);
        return (
          <g key={x.d} onClick={() => onSel(x.d)} style={{ cursor: 'pointer' }}>
            <rect x={lx - 44} y={ly - 18} width="88" height="36" fill="transparent" />
            <text x={lx} y={ly - 2} textAnchor="middle" fontSize="15" fill={sel === x.d ? 'var(--accent-text)' : 'var(--text)'} fontFamily="var(--display)">{x.d}</text>
            <text x={lx} y={ly + 13} textAnchor="middle" fontSize="12" fill="var(--muted)" fontFamily="var(--num)">{x.score ?? '—'}</text>
          </g>
        );
      })}
    </svg>
  );
}

// 축이 3개일 때: 영역별 기둥. 누르면 아래에 상세
const KO: Partial<Record<Domain, string>> = { STRENGTH: '근력', OLYMPIC: '역도', PULL: '당기기', PUSH: '밀기', SPRINT: '스프린트', ENDURANCE: FEATURES.splitCardio ? '지구력' : '심폐지구력' };
function Pillars({ data, weak, sel, onSel }: { data: { d: Domain; score: number | null }[]; weak?: Domain; sel: Domain | null; onSel: (d: Domain) => void }) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${data.length}, minmax(0, 1fr))`, gap: 10, marginTop: 4 }}>
      {data.map((x) => {
        const on = sel === x.d, low = x.d === weak;
        return (
          <button key={x.d} type="button" aria-pressed={on} onClick={() => onSel(x.d)} className="col" style={{ gap: 6, alignItems: 'stretch', padding: '12px 10px 10px', borderRadius: 14, border: '1px solid ' + (on ? 'var(--accent-line)' : 'var(--line2)'), background: on ? 'var(--accent-bg)' : 'var(--bg)', color: 'var(--text)', textAlign: 'left' }}>
            <span className="small muted" style={{ fontSize: 11, fontWeight: 700 }}>{KO[x.d]}</span>
            <span className="display" style={{ fontSize: 17, color: on ? 'var(--accent-text)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis' }}>{x.d}</span>
            <span style={{ position: 'relative', height: 120, background: 'var(--line)', borderRadius: 8, overflow: 'hidden', marginTop: 2 }}>
              <span style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: (x.score ?? 0) + '%', background: low ? 'var(--accent-line)' : 'var(--text2)', borderRadius: 8 }} />
            </span>
            <span className="num" style={{ fontSize: 28, fontWeight: 800, lineHeight: 1 }}>{x.score ?? '—'}</span>
          </button>
        );
      })}
    </div>
  );
}

export function AthleteCard() {
  const { profile } = useSession();
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const [sel, setSel] = useState<Domain | null>(null);
  const a = analyze(ws, profile.gender);
  const cur = sel ? a.domains.find((x) => x.d === sel) || null : null;
  const few = a.domains.length <= 4; // 축이 적으면 다각형 대신 기둥 그래프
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
        {few ? <Pillars data={a.domains} weak={a.weak} sel={sel} onSel={(d) => setSel(sel === d ? null : d)} /> : <Radar data={a.domains} sel={sel} onSel={(d) => setSel(sel === d ? null : d)} avg={FEATURES.averages ? avg : undefined} />}
        {FEATURES.averages && <span className="small muted" style={{ textAlign: 'center', fontSize: 11 }}><span style={{ color: 'var(--accent-line)' }}>■</span> 나 · <span style={{ letterSpacing: -1 }}>- - -</span> {band.label} 평균</span>}
        {(a.strong || a.weak) && <span className="small muted" style={{ textAlign: 'center' }}>{a.strong && <>강점 <b style={{ color: 'var(--text)' }}>{a.strong}</b></>}{a.strong && a.weak && ' · '}{a.weak && <>보완 <b style={{ color: 'var(--accent-text)' }}>{a.weak}</b></>}</span>}
        {!few && <div className="col" style={{ gap: 0 }}>
          {GROUPS.map((g) => (
            <div key={g.name} className="col" style={{ gap: 0 }}>
              <span className="small muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, marginTop: 8 }}>{g.name}</span>
              {a.domains.filter((x) => g.axes.includes(x.d)).map((x) => (
                <button key={x.d} type="button" className="toggle-row" aria-expanded={sel === x.d} onClick={() => setSel(sel === x.d ? null : x.d)} style={{ minHeight: 44 }}>
                  <span className="display" style={{ width: 96, textAlign: 'left', fontSize: 15, color: sel === x.d ? 'var(--accent-text)' : 'var(--text)' }}>{x.d}</span>
                  <span style={{ flex: 1, height: 6, background: 'var(--line)', borderRadius: 3, margin: '0 10px', overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: (x.score ?? 0) + '%', background: x.d === a.weak ? 'var(--accent-line)' : 'var(--text2)' }} /></span>
                  <span className="num" style={{ width: 30, textAlign: 'right' }}>{x.score ?? '—'}</span>
                </button>
              ))}
            </div>
          ))}
        </div>}
        {cur && <AxisDetail ws={ws} cur={cur} gender={profile.gender} />}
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

// 축을 누르면 열리는 상세: 영역마다 그래프가 다르다
function AxisDetail({ ws, cur, gender }: { ws: Workout[]; cur: { d: Domain; score: number | null; items: Item[] }; gender: 'm' | 'f' }) {
  const d = cur.d;
  return (
    <div className="col" style={{ gap: 10, paddingTop: 8, borderTop: '1px solid var(--line)' }}>
      <div className="between"><span className="display" style={{ fontSize: 24, letterSpacing: 0.5 }}>{d}</span><span className="num" style={{ fontSize: 24, color: 'var(--accent-text)', fontWeight: 800 }}>{cur.score ?? '—'}</span></div>
      <span className="small muted" style={{ marginTop: -8 }}>{DOMAIN_DESC[d]}</span>
      {(d === 'STRENGTH' || d === 'OLYMPIC') && <LoadDetail ws={ws} items={cur.items} />}
      {(d === 'PULL' || d === 'PUSH') && <SkillDetail ws={ws} d={d} />}
      {(d === 'SPRINT' || d === 'ENDURANCE') && <CardioDetail ws={ws} d={d} gender={gender} />}
      {cur.items.length > 0 && (
        <div className="col" style={{ gap: 6 }}>
          <span className="small muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>SCORE</span>
          {cur.items.map((it, i) => {
            const weak = i === cur.items.length - 1 && cur.items.length > 1;
            return (
              <div key={it.key} className="col" style={{ gap: 3 }}>
                <div className="between"><span className="small" style={{ fontWeight: 700 }}>{it.name}{i === 0 && cur.items.length > 1 && <span className="tag" style={{ marginLeft: 6 }}>센 동작</span>}{weak && <span className="pr" style={{ marginLeft: 6 }}>약한 동작</span>}</span><span className="num small">{it.score}</span></div>
                <span style={{ height: 4, background: 'var(--line)', borderRadius: 2, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: it.score + '%', background: weak ? 'var(--accent-line)' : 'var(--text2)' }} /></span>
                <span className="small muted" style={{ fontSize: 11 }}>{it.note}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Chips<T extends string>({ opts, on, set }: { opts: { id: T; label: string }[]; on: T; set: (v: T) => void }) {
  return <div className="chips" role="group">{opts.map((o) => <button key={o.id} type="button" className="chip" aria-pressed={on === o.id} onClick={() => set(o.id)} style={{ minHeight: 34, fontSize: 12 }}>{o.label}</button>)}</div>;
}

// STRENGTH · OLYMPIC: 동작별 날짜별 최고 무게 (1RM 기록 + 와드 무게)
function LoadDetail({ ws, items }: { ws: Workout[]; items: Item[] }) {
  const keys = items.filter((i) => isLoadMove(i.key)).map((i) => i.key);
  const [k, setK] = useState(keys[0] || '');
  const key = keys.includes(k) ? k : keys[0];
  if (!key) return <span className="small muted">이 축의 무게 동작을 기록하면 무게 그래프가 그려져요. 1RM은 크로스핏 화면에서 넣을 수 있어요.</span>;
  const by = new Map<string, number>();
  for (const p of wodLoadSeries(ws, key)) by.set(p.date, Math.max(by.get(p.date) || 0, p.v));
  for (const r of groupLifts(ws).get(key)?.recs || []) by.set(r.date, Math.max(by.get(r.date) || 0, r.v));
  const pts = [...by].map(([date, v]) => ({ date, v })).sort((a, b) => a.date.localeCompare(b.date));
  const one = bestOne(groupLifts(ws).get(key));
  const best = pts.length ? Math.max(...pts.map((p) => p.v)) : 0;
  return (
    <div className="col" style={{ gap: 8 }}>
      <Chips opts={keys.map((x) => ({ id: x, label: (findMove(x)?.en || x).toUpperCase() }))} on={key} set={setK} />
      <div className="between">
        <span><b className="num" style={{ fontSize: 22 }}>{best || '—'}</b><span className="muted small"> lb 최고</span></span>
        <span className="small">1RM <b className="num" style={{ fontSize: 16 }}>{one ? one.v : '—'}</b>{one && <span className="muted">lb{one.est ? ' (추정)' : ''}</span>}</span>
      </div>
      {pts.length ? <LiftChart pts={pts} height={160} /> : <span className="small muted">무게와 함께 기록하면 그래프가 그려져요.</span>}
      {pts.length === 1 && <span className="small muted">한 번 더 기록하면 선이 그려져요.</span>}
    </div>
  );
}

// PULL · PUSH: 위는 기술 사다리, 아래는 한 와드에서 한 개수
function SkillDetail({ ws, d }: { ws: Workout[]; d: 'PULL' | 'PUSH' }) {
  const ladders = LADDERS.filter((l) => l.axis === d).map((l) => ({ l, st: ladderState(ws, l) }));
  const shown = ladders.filter((x, i) => i === 0 || x.st.some((s) => s.first));
  const rows = new Map<string, { label: string; v: number; on: boolean; date: string }[]>();
  for (const w of [...ws].sort((a, b) => a.date.localeCompare(b.date))) {
    const rounds = w.format === 'AMRAP' ? Math.max(1, Number((w.result.match(/^\d+/) || ['1'])[0])) : (w.sets || 1);
    for (const m of w.moves) {
      if (axisOfMove(m.key) !== d) continue;
      const n = (m.amount.match(/\d+/g) || []).map(Number).reduce((a, b) => a + b, 0) * rounds; if (!n || findMove(m.key)?.kind !== 'r') continue;
      const arr = rows.get(m.key) || []; arr.push({ label: `${Number(w.date.slice(5, 7))}.${Number(w.date.slice(8))}`, v: n, on: w.rx, date: w.date }); rows.set(m.key, arr);
    }
  }
  const keys = [...rows.keys()].sort((a, b) => rows.get(b)!.length - rows.get(a)!.length);
  const [k, setK] = useState(keys[0] || '');
  const key = keys.includes(k) ? k : keys[0];
  const bars = key ? rows.get(key)!.slice(-12) : [];
  const md = (x: string) => `${Number(x.slice(5, 7))}.${Number(x.slice(8))}`;
  return (
    <div className="col" style={{ gap: 10 }}>
      <span className="small muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1 }}>SKILL LADDER</span>
      {shown.map(({ l, st }) => {
        const topI = st.map((s) => !!s.first).lastIndexOf(true);
        return (
          <div key={l.id} className="col" style={{ gap: 4 }}>
            {shown.length > 1 && <span className="small" style={{ fontWeight: 700, color: 'var(--text2)' }}>{l.title}</span>}
            {st.map((s, i) => (
              <div key={s.rung.name} className="between" style={{ padding: '7px 10px', borderRadius: 8, background: i === topI ? 'var(--accent)' : 'var(--card)', color: s.first ? 'var(--text)' : 'var(--muted)' }}>
                <span className="row" style={{ gap: 8 }}><span style={{ width: 10, height: 10, borderRadius: 5, border: '2px solid ' + (s.first ? 'var(--text)' : 'var(--line2)'), background: s.first ? 'var(--text)' : 'transparent' }} /><span className="small" style={{ fontWeight: s.first ? 700 : 500 }}>{s.rung.name}</span></span>
                <span className="small" style={{ fontSize: 11, opacity: 0.85 }}>{s.first ? (i === topI ? md(s.first) + ' 해냄' : md(s.first)) : i === topI + 1 ? '다음 목표' : ''}</span>
              </div>
            ))}
          </div>
        );
      })}
      <span className="small muted" style={{ fontSize: 11, lineHeight: 1.5 }}>Rx로 저장한 와드에 들어간 동작으로 자동으로 채워져요.</span>
      <span className="small muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, marginTop: 4 }}>REPS PER WOD</span>
      {key ? <>
        <Chips opts={keys.map((x) => ({ id: x, label: (findMove(x)?.en || x).toUpperCase() }))} on={key} set={setK} />
        <BarChart bars={bars} unit="reps" />
        <span className="small muted" style={{ fontSize: 11 }}><span style={{ color: 'var(--accent-line)' }}>■</span> Rx · <span style={{ color: 'var(--muted)' }}>■</span> Scaled · 최근 12번</span>
      </> : <span className="small muted">이 축의 동작을 와드에 넣어 기록하면 개수 그래프가 그려져요.</span>}
    </div>
  );
}

// SPRINT · ENDURANCE: 종목별 페이스 + 거리별 최고 (+ 월별 거리)
function CardioDetail({ ws, d, gender }: { ws: Workout[]; d: 'SPRINT' | 'ENDURANCE'; gender: 'm' | 'f' }) {
  void gender;
  const efs = allEfforts(ws).filter((e) => !FEATURES.splitCardio || e.sprint === (d === 'SPRINT'));
  const mods = MODALITIES.filter((m) => efs.some((e) => e.mod.id === m.id) || (d === 'ENDURANCE' && monthlyVolume(ws, m.id).length)).sort((a, b) => efs.filter((e) => e.mod.id === b.id).length - efs.filter((e) => e.mod.id === a.id).length);
  const [mid, setMid] = useState(mods[0]?.id || '');
  const m = mods.find((x) => x.id === mid) || mods[0];
  if (!m) return <span className="small muted">기록 화면에서 CARDIO 형식으로 {d === 'SPRINT' ? 'Row 500m, Run 400m 같은 짧은' : 'Run 5km, Row 2000m 같은 긴'} 유산소를 기록하면 페이스 그래프가 그려져요. 유산소 하나만 넣은 For Time 기록도 들어가요.</span>;
  const mine = efs.filter((e) => e.mod.id === m.id);
  const cal = mine.length ? mine.filter((e) => e.cal).length > mine.length / 2 : !m.dist;
  const es = mine.filter((e) => e.cal === cal);
  // 날짜별 가장 좋은 페이스
  const by = new Map<string, number>();
  for (const e of es) { const p = paceOf(e), o = by.get(e.date); if (o === undefined || (cal ? p > o : p < o)) by.set(e.date, p); }
  const pts = [...by].map(([date, v]) => ({ date, v })).sort((a, b) => a.date.localeCompare(b.date));
  const unit = cal ? 'cal/min' : m.per >= 1000 ? '/km' : `/${m.per}m`;
  const fmt = (v: number) => (cal ? v.toFixed(1) : mmss(v));
  // 거리별 최고 기록
  const bestBy = new Map<string, Effort>();
  for (const e of mine) { const k = (e.cal ? 'c' : 'd') + (e.w.capMin ? 't' + e.w.capMin : e.amount); const o = bestBy.get(k); if (!o || (e.w.capMin ? e.amount > o.amount : e.sec < o.sec)) bestBy.set(k, e); }
  const bests = [...bestBy.values()].sort((a, b) => a.amount - b.amount);
  const vol = d === 'ENDURANCE' ? monthlyVolume(ws, m.id).slice(-6) : [];
  const volCal = vol.length > 0 && vol.every((v) => !v.km);
  return (
    <div className="col" style={{ gap: 8 }}>
      <Chips opts={mods.map((x) => ({ id: x.id, label: x.label }))} on={m.id} set={setMid} />
      {pts.length ? <>
        <div className="between"><span><b className="num" style={{ fontSize: 22 }}>{fmt(cal ? Math.max(...pts.map((p) => p.v)) : Math.min(...pts.map((p) => p.v)))}</b><span className="muted small"> {unit} 최고</span></span><span className="small muted">PACE</span></div>
        <PaceChart pts={pts} fmt={fmt} lower={!cal} unit={unit} height={160} />
        {pts.length === 1 && <span className="small muted">한 번 더 기록하면 선이 그려져요.</span>}
        <span className="small muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, marginTop: 4 }}>BEST BY DISTANCE</span>
        <div className="col" style={{ gap: 0 }}>
          {bests.map((e) => (
            <div key={e.w.id + ':' + e.amount + ':' + (e.set || 0)} className="between" style={{ minHeight: 38, borderBottom: '1px solid var(--line)' }}>
              <span className="small">{m.label} {e.w.capMin ? `${e.w.capMin}분` : amountText(e)}</span>
              <span className="num" style={{ fontWeight: 800 }}>{e.w.capMin ? amountText(e) : mmss(e.sec)}</span>
            </div>
          ))}
        </div>
      </> : <span className="small muted">{m.label} 페이스는 CARDIO 형식 기록에서 나와요. 섞인 와드 속 {m.label}는 거리만 더해요.</span>}
      {vol.length > 0 && <>
        <span className="small muted" style={{ fontSize: 11, fontWeight: 700, letterSpacing: 1, marginTop: 4 }}>MONTHLY {volCal ? 'CAL' : 'DISTANCE'}</span>
        <BarChart bars={vol.map((v) => ({ label: `${Number(v.month.slice(5))}월`, v: volCal ? v.cal : Math.round(v.km * 10) / 10 }))} unit={volCal ? 'cal' : 'km'} />
      </>}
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
