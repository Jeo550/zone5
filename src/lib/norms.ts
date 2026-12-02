import { FEATURES } from './features';
import type { Profile, Workout } from './db';
import { findBench } from './benchmarks';
import { scoreOf } from './util';
import cf from '../data/cfnorms.json';
import { EXTRA } from './normsExtra';

// 운동하는 사람들 평균과 비교 (남녀 따로, 나이대·체중대별)
// 분위수 [10%, 25%, 50%, 75%, 90%] 와 표본 수
export type Quant = [number, number, number, number, number, number];
export const AGE_BANDS: [number, number][] = [[16, 24], [25, 29], [30, 34], [35, 39], [40, 44], [45, 70]];
const W_BANDS: Record<'m' | 'f', number[]> = { m: [150, 170, 190, 210], f: [120, 135, 150, 170] }; // lb 경계

export interface Metric {
  key: string; name: string; unit: 'lb' | 'sec' | 'reps';
  lower: boolean; // 낮을수록 좋음 (시간)
  src: 'cf' | 'sl' | 'hx';
}
export const METRICS: Metric[] = ([
  { key: 'backsq', name: '백 스쿼트 1RM', unit: 'lb', lower: false, src: 'cf' },
  { key: 'deadlift', name: '데드리프트 1RM', unit: 'lb', lower: false, src: 'cf' },
  { key: 'bench', name: '벤치 프레스 1RM', unit: 'lb', lower: false, src: 'sl' },
  { key: 'press', name: '스트릭트 프레스 1RM', unit: 'lb', lower: false, src: 'sl' },
  { key: 'frontsq', name: '프론트 스쿼트 1RM', unit: 'lb', lower: false, src: 'sl' },
  { key: 'candj', name: '클린 앤 저크 1RM', unit: 'lb', lower: false, src: 'cf' },
  { key: 'snatch', name: '스내치 1RM', unit: 'lb', lower: false, src: 'cf' },
  { key: 'fran', name: 'Fran', unit: 'sec', lower: true, src: 'cf' },
  { key: 'grace', name: 'Grace', unit: 'sec', lower: true, src: 'cf' },
  { key: 'helen', name: 'Helen', unit: 'sec', lower: true, src: 'cf' },
  { key: 'hyrox', name: '하이록스 완주', unit: 'sec', lower: true, src: 'hx' }
] as Metric[]).filter((m) => FEATURES.hyrox || m.key !== 'hyrox');

export const SOURCES: Record<Metric['src'], string> = {
  cf: 'CrossFit Open 2015 참가자 공개 프로필 (Kaggle "CrossFit Athletes", 약 42만 명 중 기록 입력자). 본인이 입력한 기록이라 일반 박스 회원 평균보다 조금 높을 수 있어요.',
  sl: EXTRA.slSource,
  hx: EXTRA.hxSource
};

// 앱 동작 키 → 비교 지표
const LIFT_OF: Record<string, string> = { 'back-squat': 'backsq', deadlift: 'deadlift', 'bench-press': 'bench', 'strict-press': 'press', 'front-squat': 'frontsq', 'clean-jerk': 'candj', snatch: 'snatch' };

const toLb = (kg?: number) => (kg ? kg * 2.20462 : undefined);
export function ageOf(p: Profile): number | undefined { return p.birthYear ? new Date().getFullYear() - p.birthYear : undefined; }

export function bandIdx(p: Profile): { a: number; w: number; label: string; guessed: boolean } {
  const age = ageOf(p), wlb = toLb(p.weight);
  const a = age === undefined ? 1 : Math.max(0, AGE_BANDS.findIndex(([lo, hi]) => age >= lo && age <= hi) === -1 ? (age < 16 ? 0 : 5) : AGE_BANDS.findIndex(([lo, hi]) => age >= lo && age <= hi));
  const bounds = W_BANDS[p.gender];
  const w = wlb === undefined ? 2 : bounds.filter((b) => wlb >= b).length;
  const [alo, ahi] = AGE_BANDS[a];
  const ageL = a === 5 ? '45세 이상' : a === 0 ? '24세 이하' : `${alo}~${ahi}세`;
  const kgB = [0, ...bounds, 999].map((x) => Math.round(x / 2.20462));
  const wL = w === 0 ? `${kgB[1]}kg 미만` : w === 4 ? `${kgB[4]}kg 이상` : `${kgB[w]}~${kgB[w + 1]}kg`;
  return { a, w, label: `${p.gender === 'm' ? '남자' : '여자'} · ${ageL} · ${wL}`, guessed: age === undefined || wlb === undefined };
}

export function quantOf(key: string, p: Profile): Quant | null {
  const { a, w } = bandIdx(p), g = p.gender;
  const m = (cf as unknown as { m: Record<string, Record<string, Quant[][]>> }).m[key];
  if (m) return m[g][a][w];
  const e = EXTRA.q(key, g, a, toLb(p.weight));
  return e;
}

// 이 값보다 못한 사람 비율 (0~100)
export function beatPct(v: number, q: Quant, lower: boolean): number {
  const xs = q.slice(0, 5), ps = [10, 25, 50, 75, 90];
  const val = lower ? -v : v, pts = lower ? xs.map((x) => -x) : xs;
  // pts 오름차순 보장
  const order = pts.map((x, i) => [x, ps[i]] as [number, number]).sort((a, b) => a[0] - b[0]);
  if (val <= order[0][0]) { const span = order[1][0] - order[0][0] || 1; return Math.max(1, 10 - ((order[0][0] - val) / span) * 15); }
  if (val >= order[4][0]) { const span = order[4][0] - order[3][0] || 1; return Math.min(99, 90 + ((val - order[4][0]) / span) * 15 * 0.6); }
  for (let i = 0; i < 4; i++) {
    const [x0, p0] = order[i], [x1, p1] = order[i + 1];
    if (val >= x0 && val <= x1) return p0 + ((val - x0) / (x1 - x0 || 1)) * (p1 - p0);
  }
  return 50;
}

export interface Compare { m: Metric; mine: number; q: Quant; beat: number; top: number; diff: string; better: boolean }

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export const fmtVal = (m: Metric, v: number) => (m.unit === 'sec' ? (v >= 3600 ? `${Math.floor(v / 3600)}:${mmss(v % 3600).padStart(5, '0')}` : mmss(v)) : `${Math.round(v)}${m.unit === 'lb' ? 'lb' : '개'}`);

// 내 기록에서 지표별 최고값 뽑기
export function myBests(ws: Workout[]): Record<string, number> {
  const best: Record<string, number> = {};
  const up = (k: string, v: number, lower: boolean) => { if (!v || !isFinite(v)) return; if (best[k] === undefined || (lower ? v < best[k] : v > best[k])) best[k] = v; };
  for (const w of ws) {
    if (w.format === '근력' && w.result) {
      const k = LIFT_OF[w.moves[0]?.key];
      // 1RM 기록만 (3RM·5RM은 1RM으로 환산: Epley)
      const ns = (w.result.match(/\d+(\.\d+)?/g) || []).map(Number);
      if (k && ns.length) { const v = Math.max(...ns), r = w.rm || 1; up(k, r > 1 ? v * (1 + r / 30) : v, false); }
    }
    if (w.sport === 'crossfit' && w.name) {
      const b = findBench(w.name);
      const k = b ? b.name.toLowerCase() : '';
      if ((k === 'fran' || k === 'grace' || k === 'helen') && w.result && !w.capped && (w.sets || 1) === (b!.sets || 1) && w.rx !== false) {
        const s = scoreOf(w.format, w.result);
        if (s && s.v < 1e6) up(k, s.v, true);
      }
    }
    if (w.sport === 'hyrox' && w.result && ((w.splits?.length || 0) >= 16 || /레이스|race|시뮬|대회/i.test(w.name || ''))) {
      const s = scoreOf('For Time', w.result);
      if (s && s.v > 2700 && s.v < 14400) up('hyrox', s.v, true);
    }
  }
  return best;
}

export function compareAll(ws: Workout[], p: Profile): Compare[] {
  const best = myBests(ws), out: Compare[] = [];
  for (const m of METRICS) {
    const mine = best[m.key]; if (mine === undefined) continue;
    const q = quantOf(m.key, p); if (!q) continue;
    const beat = beatPct(mine, q, m.lower), med = q[2];
    const d = m.lower ? med - mine : mine - med;
    const diff = Math.abs(d) < (m.unit === 'sec' ? 2 : 1) ? '평균과 비슷해요' : m.unit === 'sec' ? `평균보다 ${mmss(Math.abs(d))} ${d > 0 ? '빨라요' : '느려요'}` : `평균보다 ${Math.round(Math.abs(d))}lb ${d > 0 ? '더 들어요' : '덜 들어요'}`;
    out.push({ m, mine, q, beat: Math.round(beat), top: Math.max(1, Math.round(100 - beat)), diff, better: d >= 0 });
  }
  return out;
}

// 육각형 위에 겹칠 "평균인 사람" 영역 점수 (분석 점수와 같은 기준으로 환산)
export function avgDomainScores(p: Profile): Record<string, number> {
  const g = p.gender === 'f' ? 1 : 0;
  const med = (k: string) => quantOf(k, p)?.[2];
  const r = (v: number | undefined, elite: [number, number], lower = false) => (v ? Math.max(0, Math.min(100, (lower ? elite[g] / v : v / elite[g]) * 100 * 0.85 + 6)) : 0);
  const avg = (xs: number[]) => Math.round(xs.filter((x) => x > 0).reduce((a, b) => a + b, 0) / Math.max(1, xs.filter((x) => x > 0).length));
  return {
    STRENGTH: avg([r(med('backsq'), [405, 275]), r(med('deadlift'), [500, 335])]),
    OLYMPIC: avg([r(med('candj'), [300, 205]), r(med('snatch'), [235, 160]), r(med('grace'), [105, 120], true)]),
    PULL: avg([r(med('pullups'), [100, 100])]),
    PUSH: 0,
    SPRINT: avg([r(med('fran'), [150, 180], true)]),
    ENDURANCE: avg([r(med('helen'), [450, 510], true), r(med('run5k'), [1080, 1200], true)]),
    HYROX: avg([r(med('hyrox'), [3900, 4320], true)])
  };
}
