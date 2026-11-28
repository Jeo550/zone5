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
