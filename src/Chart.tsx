import { displayResult, scoreOf } from './lib/util';
import type { Workout } from './lib/db';

// 기록 추이: 위로 갈수록 좋은 기록 (For Time은 짧을수록 위)
export function TrendChart({ ws, height = 120 }: { ws: Workout[]; height?: number }) {
  const pts = ws.map((w) => ({ w, s: scoreOf(w.format, w.result) })).filter((p) => p.s && p.s.v < 1e6).sort((a, b) => a.w.date.localeCompare(b.w.date));
  if (pts.length < 2) return <p className="small muted" style={{ margin: 0 }}>{pts.length === 1 ? '한 번 더 하면 그래프가 그려져요.' : '아직 기록이 없어요.'}</p>;
  const W = 320, H = height, P = 14;
  const vals = pts.map((p) => (p.s!.higher ? p.s!.v : -p.s!.v));
  const min = Math.min(...vals), max = Math.max(...vals), span = max - min || 1;
  const xy = vals.map((v, i) => [P + (i * (W - 2 * P)) / (pts.length - 1), H - P - ((v - min) / span) * (H - 2 * P)]);
  const bestI = vals.indexOf(max);
  return (
    <svg viewBox={`0 0 ${W} ${H + 18}`} width="100%" role="img" aria-label="기록 추이 그래프">
      <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="var(--line)" />
      <polyline points={xy.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--text2)" strokeWidth="2" strokeLinejoin="round" />
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === bestI ? 5 : 3} fill={i === bestI ? 'var(--accent-line)' : 'var(--text)'} />)}
      <text x={xy[bestI][0]} y={Math.max(12, xy[bestI][1] - 10)} textAnchor="middle" fontSize="11" fill="var(--accent-text)" fontWeight="700">{displayResult(pts[bestI].w.format, pts[bestI].w.result)}</text>
      <text x={P} y={H + 14} fontSize="10" fill="var(--muted)">{pts[0].w.date.slice(5).replace('-', '.')}</text>
      <text x={W - P} y={H + 14} fontSize="10" fill="var(--muted)" textAnchor="end">{pts[pts.length - 1].w.date.slice(5).replace('-', '.')}</text>
    </svg>
  );
}

// 무게 성장 그래프: 가로 = 날짜(실제 간격), 세로 = 무게(lb)
export function LiftChart({ pts, height = 170 }: { pts: { date: string; v: number }[]; height?: number }) {
  if (!pts.length) return <p className="small muted" style={{ margin: 0 }}>아직 기록이 없어요. 아래에서 첫 기록을 넣어 보세요.</p>;
  const W = 320, H = height, L = 38, R = 14, T = 22, B = 22;
  const t = (d: string) => new Date(d + 'T00:00:00').getTime();
  const t0 = t(pts[0].date), t1 = t(pts[pts.length - 1].date), tspan = t1 - t0 || 1;
  const vs = pts.map((p) => p.v);
  let lo = Math.min(...vs), hi = Math.max(...vs);
  const pad = Math.max(5, (hi - lo) * 0.15); lo = Math.max(0, lo - pad); hi += pad;
  const step = niceStep((hi - lo) / 3); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
  const X = (d: string) => (pts.length === 1 ? (L + W - R) / 2 : L + ((t(d) - t0) / tspan) * (W - L - R));
  const Y = (v: number) => T + (1 - (v - lo) / (hi - lo || 1)) * (H - T - B);
  const ticks: number[] = []; for (let v = lo; v <= hi + 0.001; v += step) ticks.push(v);
  const bestI = vs.indexOf(Math.max(...vs)), lastI = pts.length - 1;
  // 그때까지 최고를 넘은 날 = PR
  let run = -1; const isPr = vs.map((v) => (v > run ? ((run = v), true) : false));
  const md = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8))}`;
  const xy = pts.map((p) => [X(p.date), Y(p.v)]);
  const area = pts.length > 1 ? `M${xy[0][0]},${H - B} ` + xy.map(([x, y]) => `L${x},${y}`).join(' ') + ` L${xy[lastI][0]},${H - B} Z` : '';
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={'무게 성장 그래프: ' + pts.map((p) => `${md(p.date)} ${p.v}lb`).join(', ')}>
      <defs><linearGradient id="liftfill" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#7a1f2b" stopOpacity="0.45" /><stop offset="1" stopColor="#7a1f2b" stopOpacity="0" /></linearGradient></defs>
      {ticks.map((v) => (
        <g key={v}>
          <line x1={L} x2={W - R} y1={Y(v)} y2={Y(v)} stroke="var(--line)" />
          <text x={L - 6} y={Y(v) + 4} fontSize="10" fill="var(--muted)" textAnchor="end" fontFamily="var(--num)">{Math.round(v)}</text>
        </g>
      ))}
      <text x={L - 6} y={T - 10} fontSize="9" fill="var(--muted)" textAnchor="end">lb</text>
      {area && <path d={area} fill="url(#liftfill)" />}
      {pts.length > 1 && <polyline points={xy.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--text)" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round" />}
      {xy.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === bestI ? 5.5 : isPr[i] ? 4 : 3} fill={isPr[i] ? 'var(--accent-line)' : 'var(--bg)'} stroke={isPr[i] ? 'var(--accent-line)' : 'var(--text)'} strokeWidth="2" />)}
      <text x={Math.min(W - R - 2, Math.max(L + 14, xy[bestI][0]))} y={Math.max(11, xy[bestI][1] - 11)} textAnchor="middle" fontSize="12" fill="var(--accent-text)" fontWeight="700" fontFamily="var(--num)">{vs[bestI]}</text>
      {lastI !== bestI && <text x={Math.min(W - R - 2, xy[lastI][0])} y={xy[lastI][1] + 17 > H - B - 2 ? xy[lastI][1] - 10 : xy[lastI][1] + 17} textAnchor="end" fontSize="11" fill="var(--text2)" fontFamily="var(--num)">{vs[lastI]}</text>}
      <text x={L} y={H - 6} fontSize="10" fill="var(--muted)" fontFamily="var(--num)">{md(pts[0].date)}</text>
      {pts.length > 1 && <text x={W - R} y={H - 6} fontSize="10" fill="var(--muted)" textAnchor="end" fontFamily="var(--num)">{md(pts[lastI].date)}</text>}
    </svg>
  );
}

function niceStep(raw: number): number {
  const r = Math.max(raw, 1), p = Math.pow(10, Math.floor(Math.log10(r))), n = r / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}
