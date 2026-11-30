import type { Profile, Workout } from './db';
import { BENCHMARKS, findBench } from './benchmarks';
import { findMove } from './movements';
import { scoreOf, weekStart } from './util';
import { compareAll } from './norms';
import { FEATURES } from './features';

// 수식어(칭호)와 미션. 서버 없이 기록에서 바로 계산한다.

export type Tier = 'b' | 's' | 'g' | 'p' | 'l';
export const TIER_NAME: Record<Tier, string> = { b: '브론즈', s: '실버', g: '골드', p: '플래티넘', l: '레전드' };
export type Cat = '꾸준함' | '벤치마크' | '근력' | '역도' | '체조' | '엔진' | '볼륨' | '하이록스' | '평균 비교' | '미션' | '히든';
export const CATS: Cat[] = ['꾸준함', '벤치마크', '근력', '역도', '체조', '엔진', '볼륨', '하이록스', '평균 비교', '미션', '히든'];
export const shownCats = (): Cat[] => CATS.filter((c) => (FEATURES.missions || c !== '미션') && (FEATURES.hyrox || c !== '하이록스') && (FEATURES.averages || c !== '평균 비교'));

export interface Title { id: string; name: string; cat: Cat; tier: Tier; desc: string; hidden?: boolean; test: (s: Stats) => boolean; prog?: (s: Stats) => [number, number] }

// ---------- 기록 요약 ----------
const nums = (s?: string) => ((s || '').match(/\d+(\.\d+)?/g) || []).map(Number);
const sumAmt = (a: string) => nums(a).reduce((x, y) => x + y, 0);
const SKIP = (w: Workout) => w.sport === 'hyrox' && (w.splits?.length || 0) > 0; // 레이스 기록은 동작 볼륨에서 제외

export interface Stats {
  total: number; days: number; weekStreak: number; bestMonth: number; maxDay: number;
  rx: number; scaled: number; team: number; prs: number; notes: number; formats: number;
  moves: Set<string>; reps: Record<string, number>; dist: Record<string, number>; cal: Record<string, number>; oneMax: Record<string, number>; oneDist: Record<string, number>;
  lift: Record<string, number>; tonnage: number; bw?: number;
  bench: Record<string, { done: number; best?: number; higher: boolean }>;
  races: number; sims: number; hyBest?: number; station: number[]; runs: number[]; rz?: number;
  early: number; late: number; weekend: number; monday: number; jan1: boolean; xmas: boolean; revenge: number; capEscape: boolean; hybridWeeks: number; longMin: number;
  top: number; topCount25: number; aboveAll: boolean; compared: number;
  missionWeeks: number; missionMonths: number; missionSeasons: number;
}

const LIFT_KEYS = ['back-squat', 'front-squat', 'deadlift', 'bench-press', 'strict-press', 'push-press', 'overhead-squat', 'snatch', 'power-snatch', 'clean', 'power-clean', 'clean-jerk', 'push-jerk', 'thruster'];

export function stats(ws: Workout[], p: Profile): Stats {
  const sorted = [...ws].sort((a, b) => (a.date + a.createdAt).localeCompare(b.date + b.createdAt));
  const dates = new Set(sorted.map((w) => w.date));
  const byWeek = new Map<string, Workout[]>(), byMonth = new Map<string, number>(), byDay = new Map<string, number>();
  for (const w of sorted) { const k = weekStart(w.date); byWeek.set(k, [...(byWeek.get(k) || []), w]); byMonth.set(w.date.slice(0, 7), (byMonth.get(w.date.slice(0, 7)) || 0) + 1); byDay.set(w.date, (byDay.get(w.date) || 0) + 1); }
  // 주 3회 이상 연속 주
  let weekStreak = 0, run = 0, prev = '';
  for (const k of [...byWeek.keys()].sort()) {
    const ok = (byWeek.get(k)!.length >= 3);
    const next = prev ? new Date(new Date(prev).getTime() + 7 * 86400000).toISOString().slice(0, 10) : '';
    run = ok ? (prev && next === k ? run + 1 : 1) : 0; if (ok) prev = k; else prev = '';
    weekStreak = Math.max(weekStreak, run);
  }
  const s: Stats = {
    total: ws.length, days: dates.size, weekStreak, bestMonth: Math.max(0, ...byMonth.values()), maxDay: Math.max(0, ...byDay.values()),
    rx: ws.filter((w) => w.rx && w.sport === 'crossfit').length, scaled: ws.filter((w) => !w.rx).length, team: ws.filter((w) => (w.team || 1) > 1).length,
    prs: ws.filter((w) => w.pr).length, notes: ws.filter((w) => (w.good || w.bad || w.next || '').trim()).length, formats: new Set(ws.map((w) => w.format)).size,
    moves: new Set(), reps: {}, dist: {}, cal: {}, oneMax: {}, oneDist: {}, lift: {}, tonnage: 0, bw: p.weight ? p.weight * 2.20462 : undefined,
    bench: {}, races: 0, sims: 0, station: [], runs: [], early: 0, late: 0, weekend: 0, monday: 0, jan1: false, xmas: false, revenge: 0, capEscape: false, hybridWeeks: 0, longMin: 0,
    top: 0, topCount25: 0, aboveAll: false, compared: 0, missionWeeks: 0, missionMonths: 0, missionSeasons: 0
  };
  const seenWod = new Map<string, number>(), cappedWods = new Set<string>();
  for (const w of sorted) {
    const d = new Date(w.date + 'T12:00:00'), dow = d.getDay(), h = new Date(w.createdAt).getHours();
    if (h < 7) s.early++; if (h >= 22) s.late++; if (dow === 0 || dow === 6) s.weekend++; if (dow === 1) s.monday++;
    if (w.date.slice(5) === '01-01') s.jan1 = true; if (w.date.slice(5) === '12-25') s.xmas = true;
    s.longMin = Math.max(s.longMin, w.durationMin || 0);
    const sets = w.sets || 1;
    if (!SKIP(w)) for (const mv of w.moves || []) {
      s.moves.add(mv.key);
      const def = findMove(mv.key), amt = sumAmt(mv.amount) * (w.format === '근력' ? 1 : sets);
      if (def?.kind === 'd') { s.dist[mv.key] = (s.dist[mv.key] || 0) + amt; s.oneDist[mv.key] = Math.max(s.oneDist[mv.key] || 0, amt); }
      else if (def?.kind === 'c') s.cal[mv.key] = (s.cal[mv.key] || 0) + amt;
      else { s.reps[mv.key] = (s.reps[mv.key] || 0) + amt; s.oneMax[mv.key] = Math.max(s.oneMax[mv.key] || 0, amt); }
      const lb = Math.max(0, ...nums(mv.kg));
      if (lb && def?.kind === 'w') s.tonnage += lb * Math.max(1, amt);
      if (lb && LIFT_KEYS.includes(mv.key) && w.format === '근력') s.lift[mv.key] = Math.max(s.lift[mv.key] || 0, lb);
    }
    if (w.format === '근력' && w.result && w.moves[0]) {
      const v = Math.max(0, ...nums(w.result)), r = w.rm || 1;
      const k = w.moves[0].key; if (v) s.lift[k] = Math.max(s.lift[k] || 0, r > 1 ? v * (1 + r / 30) : v);
    }
    const b = w.sport === 'crossfit' && w.name ? findBench(w.name) : undefined;
    if (b && w.result && (w.sets || 1) === (b.sets || 1)) {
      const k = b.name.toLowerCase(), e = s.bench[k] || { done: 0, higher: b.format !== 'For Time' };
      e.done++;
      const sc = scoreOf(w.format, w.result);
      if (sc && !w.capped && w.rx && sc.v < 1e6) e.best = e.best === undefined ? sc.v : sc.higher ? Math.max(e.best, sc.v) : Math.min(e.best, sc.v);
      s.bench[k] = e;
    }
    // 같은 WOD 재도전에서 기록 단축
    const key = `${w.sport}|${w.format}|${(w.name || '').trim().toLowerCase()}|${w.sets || 1}`;
    const sc = w.name && w.result ? scoreOf(w.format, w.result) : null;
    if (sc && w.format !== '근력') {
      const before = seenWod.get(key);
      if (before !== undefined && (sc.higher ? sc.v > before : sc.v < before)) s.revenge++;
      if (before === undefined || (sc.higher ? sc.v > before : sc.v < before)) seenWod.set(key, sc.v);
      if (w.capped) cappedWods.add(key); else if (cappedWods.has(key)) s.capEscape = true;
    }
    if (w.sport === 'hyrox') {
      const tot = scoreOf('For Time', w.result || '');
      const isRace = /레이스|race|대회/i.test(w.name || ''), isFull = (w.splits?.length || 0) >= 16;
      if (isFull || isRace) { if (/시뮬/i.test(w.name || '')) s.sims++; else s.races++; if (tot && tot.v > 2700 && tot.v < 14400) s.hyBest = Math.min(s.hyBest ?? 1e9, tot.v); }
      for (const sp of w.splits || []) {
        const si = STATION_LABELS.indexOf(sp.label);
        if (si >= 0) s.station[si] = Math.min(s.station[si] ?? 1e9, sp.sec);
        else if (/^Run|런/.test(sp.label)) { const ri = Number((sp.label.match(/\d+/) || ['0'])[0]) - 1; if (ri >= 0 && ri < 8) s.runs[ri] = Math.min(s.runs[ri] ?? 1e9, sp.sec); }
        else if (sp.label === 'Roxzone') s.rz = Math.min(s.rz ?? 1e9, sp.sec);
      }
    }
  }
  for (const list of byWeek.values()) if (list.some((w) => w.sport === 'crossfit') && list.some((w) => w.sport === 'hyrox')) s.hybridWeeks++;
  const cmp = compareAll(ws, p);
  s.compared = cmp.length;
  s.top = cmp.length ? Math.min(...cmp.map((c) => c.top)) : 0;
  s.topCount25 = cmp.filter((c) => c.top <= 25).length;
  s.aboveAll = cmp.length >= 4 && cmp.every((c) => c.better);
  const m = FEATURES.missions ? missionHistory(ws) : { weeks: 0, months: 0, seasons: 0 };
  s.missionWeeks = m.weeks; s.missionMonths = m.months; s.missionSeasons = m.seasons;
  return s;
}
const STATION_LABELS = ['SkiErg 1000m', 'Sled Push 50m', 'Sled Pull 50m', 'Burpee Broad Jump 80m', 'Row 1000m', 'Farmers Carry 200m', 'Sandbag Lunges 100m', 'Wall Balls 100'];
const STATION_KO = ['스키', '슬레드 푸시', '슬레드 풀', '버피 브로드 점프', '로잉', '파머스 캐리', '샌드백 런지', '월볼'];
const STATION_SHARE = [5.6, 4.6, 5.9, 6.8, 5.8, 2.6, 5.4, 6.3];

// 벤치마크 엘리트 기준 (초 또는 라운드) [남, 여]
const BENCH_ELITE_PAIR: Record<string, [number, number]> = {
  fran: [150, 180], diane: [150, 180], elizabeth: [210, 240], karen: [360, 420], annie: [420, 450], jackie: [360, 420], helen: [450, 510], nancy: [660, 720], kelly: [1200, 1320],
  murph: [2100, 2400], dt: [420, 480], grace: [105, 120], isabel: [105, 120], amanda: [360, 420], cindy: [30, 28], mary: [20, 17], chelsea: [30, 30]
};
const BENCH_ELITE_M: Record<string, number> = Object.fromEntries(Object.entries(BENCH_ELITE_PAIR).map(([k, v]) => [k, v[0]]));
const BENCH_ELITE_F: Record<string, number> = Object.fromEntries(Object.entries(BENCH_ELITE_PAIR).map(([k, v]) => [k, v[1]]));

// ---------- 수식어 목록 ----------
const T: Title[] = [];
const add = (t: Title) => T.push(t);
const TIERS: Tier[] = ['b', 's', 'g', 'p', 'l'];
const tierAt = (i: number, n: number): Tier => TIERS[Math.min(4, Math.round((i * 4) / Math.max(1, n - 1)))];
const mmss = (x: number) => `${Math.floor(x / 60)}:${String(Math.round(x % 60)).padStart(2, '0')}`;
const hm = (x: number) => `${Math.floor(x / 3600)}:${String(Math.floor((x % 3600) / 60)).padStart(2, '0')}`;
const n = (x: number) => x.toLocaleString('ko-KR');
function series(id: string, cat: Cat, steps: number[], names: string[], desc: (v: number) => string, val: (s: Stats) => number) {
  steps.forEach((v, i) => add({ id: `${id}-${v}`, name: names[i], cat, tier: tierAt(i, steps.length), desc: desc(v), test: (s) => val(s) >= v, prog: (s) => [Math.min(v, val(s)), v] }));
}

// 꾸준함
series('total', '꾸준함', [1, 10, 25, 50, 100, 200, 365, 500, 1000], ['첫 걸음', '박스 신입', '단골', '반백 WOD', '센추리온', '더블 센추리온', '365 클럽', '오백 전사', '천 번의 WOD'], (v) => `운동 기록 누적 ${n(v)}회`, (s) => s.total);
series('days', '꾸준함', [30, 100, 365], ['한 달 출석', '100일 출석', '1년 출석'], (v) => `운동한 날 ${v}일`, (s) => s.days);
series('wstreak', '꾸준함', [2, 4, 8, 12, 26, 52], ['습관 시작', '한 달 루틴', '두 달 루틴', '분기 개근', '반년 개근', '1년 개근'], (v) => `${v}주 연속으로 주 3회 이상`, (s) => s.weekStreak);
series('month', '꾸준함', [8, 12, 16, 20, 25], ['루틴 장착', '주 3회러', '주 4회 꾸준러', '주 5회 미친 자', '박스에 사는 사람'], (v) => `한 달에 ${v}회 운동`, (s) => s.bestMonth);
add({ id: 'double-day', name: '두 탕', cat: '꾸준함', tier: 's', desc: '하루에 운동 2번 기록', test: (s) => s.maxDay >= 2 });
add({ id: 'triple-day', name: '세 탕', cat: '꾸준함', tier: 'g', desc: '하루에 운동 3번 기록', test: (s) => s.maxDay >= 3 });
series('rx', '꾸준함', [10, 50, 100, 300], ['Rx 입문', 'Rx 전사', 'Rx 백전', 'Rx 레전드'], (v) => `크로스핏 Rx ${v}회`, (s) => s.rx);
series('notes', '꾸준함', [10, 30, 100], ['기록하는 선수', '메모 장인', '훈련 일지 작가'], (v) => `운동 메모 ${v}개`, (s) => s.notes);
series('prs', '꾸준함', [1, 10, 30, 100], ['첫 PR', 'PR 사냥꾼', 'PR 수집가', 'PR 머신'], (v) => `PR ${v}번`, (s) => s.prs);

// 벤치마크
for (const b of BENCHMARKS) {
  const k = b.name.toLowerCase(), amrap = b.format !== 'For Time';
  add({ id: `bm-${k}-done`, name: `${b.name} 데뷔`, cat: '벤치마크', tier: 'b', desc: `${b.name} 첫 기록`, test: (s) => (s.bench[k]?.done || 0) >= 1 });
  add({ id: `bm-${k}-5`, name: `${b.name} 단골`, cat: '벤치마크', tier: 's', desc: `${b.name} 5번 기록`, test: (s) => (s.bench[k]?.done || 0) >= 5, prog: (s) => [Math.min(5, s.bench[k]?.done || 0), 5] });
  const E = BENCH_ELITE_M[k]; if (!E) continue;
  const mults = amrap ? [0.55, 0.7, 0.85, 1] : [2, 1.5, 1.2, 1];
  mults.forEach((mu, i) => {
    let th = E * mu;
    if (!amrap) th = Math.round(th / 15) * 15; else th = Math.round(th);
    const tier: Tier = (['s', 'g', 'p', 'l'] as Tier[])[i];
    const label = amrap ? `${b.name} ${th}라운드` : `서브 ${mmss(th)} ${b.name}`;
    add({ id: `bm-${k}-${i}`, name: i === 3 ? `${b.name} 엘리트` : label, cat: '벤치마크', tier, desc: amrap ? `${b.name} Rx ${th}라운드 이상 (남자 기준, 여자는 비슷한 비율)` : `${b.name} Rx ${mmss(th)} 안에 완주 (남자 기준, 여자는 비율로 보정)`,
      test: (s) => { const e = s.bench[k]; if (e?.best === undefined) return false; const adj = genderAdj(s, k); return amrap ? (b.format === 'AMRAP' ? e.best / 10000 : e.best) >= th * adj : e.best <= th * adj; } });
  });
}
const girls = BENCHMARKS.filter((b) => b.kind === 'Girl').map((b) => b.name.toLowerCase());
series('girls', '벤치마크', [3, 6, 10, girls.length], ['걸스 입문', '걸스 컬렉터', '걸스 마니아', '걸스 올클'], (v) => `Girls 벤치마크 ${v}개 기록`, (s) => girls.filter((g) => s.bench[g]).length);
add({ id: 'hero-murph', name: '히어로', cat: '벤치마크', tier: 'g', desc: 'Murph 완주', test: (s) => !!s.bench.murph });
add({ id: 'hero-all', name: '히어로 컬렉터', cat: '벤치마크', tier: 'p', desc: 'Murph와 DT 모두 기록', test: (s) => !!s.bench.murph && !!s.bench.dt });
add({ id: 'bm-all', name: '벤치마크 올클', cat: '벤치마크', tier: 'l', desc: `벤치마크 ${BENCHMARKS.length}개 모두 기록`, test: (s) => BENCHMARKS.every((b) => s.bench[b.name.toLowerCase()]), prog: (s) => [Object.keys(s.bench).length, BENCHMARKS.length] });

// 근력·역도 (lb)
const LIFTS: [string, string, Cat, number[]][] = [
  ['back-squat', '백 스쿼트', '근력', [135, 185, 225, 275, 315, 365, 405, 495]],
  ['front-squat', 'Front Squat', '근력', [135, 185, 225, 275, 315, 365]],
  ['deadlift', 'Deadlift', '근력', [185, 225, 315, 365, 405, 495, 585]],
  ['bench-press', 'Bench Press', '근력', [95, 135, 185, 225, 275, 315]],
  ['strict-press', 'Strict Press', '근력', [65, 95, 115, 135, 155, 185]],
  ['push-press', 'Push Press', '근력', [95, 135, 185, 225]],
  ['overhead-squat', 'Overhead Squat', '역도', [95, 135, 185, 225]],
  ['snatch', 'Snatch', '역도', [65, 95, 135, 165, 185, 225]],
  ['power-snatch', 'Power Snatch', '역도', [95, 135, 165, 185]],
  ['clean', 'Clean', '역도', [95, 135, 185, 225, 275, 315]],
  ['power-clean', 'Power Clean', '역도', [135, 185, 225, 275]],
  ['clean-jerk', 'Clean & Jerk', '역도', [95, 135, 185, 225, 255, 295]],
  ['push-jerk', 'Push Jerk', '역도', [135, 185, 225, 275]]
];
for (const [k, , cat, steps] of LIFTS) { const en = findMove(k)?.en || k; series(`lift-${k}`, cat, steps, steps.map((v) => `${en} ${v}`), (v) => `${en} 1RM ${v}lb 이상`, (s) => s.lift[k] || 0); }
series('total-club', '근력', [600, 800, 1000, 1200, 1500], ['600 클럽', '800 클럽', '1000lb 클럽', '1200lb 클럽', '1500lb 클럽'], (v) => `Back Squat + Deadlift + Bench 합계 ${v}lb`, (s) => (s.lift['back-squat'] || 0) + (s.lift.deadlift || 0) + (s.lift['bench-press'] || 0));
const LIFT_KO: Record<string, string> = Object.fromEntries(LIFTS.map(([k]) => [k, findMove(k)?.en || k]));
const BW: [string, string, Cat, number, Tier][] = [
  ['back-squat', '보디웨이트 Squat', '근력', 1, 'b'], ['back-squat', '1.5배 Squatter', '근력', 1.5, 'g'], ['back-squat', '더블 보디웨이트 Squat', '근력', 2, 'l'],
  ['deadlift', '더블 보디웨이트 Deadlift', '근력', 2, 'g'], ['deadlift', '2.5배 Deadlifter', '근력', 2.5, 'l'],
  ['bench-press', '보디웨이트 벤치', '근력', 1, 'g'], ['bench-press', '1.5배 벤치', '근력', 1.5, 'l'],
  ['strict-press', '보디웨이트 프레스', '근력', 1, 'l'], ['strict-press', '0.75배 프레스', '근력', 0.75, 'g'],
  ['snatch', '보디웨이트 Snatch', '역도', 1, 'p'], ['clean-jerk', '보디웨이트 Clean & Jerk', '역도', 1, 'g'], ['clean-jerk', '1.25배 Clean & Jerk', '역도', 1.25, 'p']
];
for (const [k, name, cat, x, tier] of BW) add({ id: `bw-${k}-${x}`, name, cat, tier, desc: `${LIFT_KO[k]} 1RM이 체중의 ${x}배 (체중 입력 필요)`, test: (s) => !!s.bw && (s.lift[k] || 0) >= s.bw * x });
series('tonnage', '볼륨', [10000, 50000, 100000, 500000, 1000000], ['1만 lb', '5만 lb', '10만 lb', '50만 lb', '밀리언 파운더'], (v) => `누적으로 든 무게 ${n(v)}lb`, (s) => s.tonnage);

// 체조
const FIRSTS: [string, string, Tier][] = [['pull-up', '첫 Pull-up', 'b'], ['chest-to-bar', '첫 C2B', 's'], ['toes-to-bar', '첫 T2B', 's'], ['handstand-push-up', '첫 HSPU', 's'], ['handstand-walk', '첫 Handstand Walk', 'g'], ['muscle-up', '첫 링 Muscle-up', 'g'], ['bar-muscle-up', '첫 Bar Muscle-up', 'g'], ['rope-climb', '첫 Rope Climb', 's'], ['pistol', '첫 피스톨', 's'], ['double-under', '첫 Double Under', 'b'], ['ring-dip', '첫 Ring Dip', 's']];
for (const [k, name, tier] of FIRSTS) add({ id: `first-${k}`, name, cat: '체조', tier, desc: `${name.slice(2)} 기록하기`, test: (s) => s.moves.has(k) });
const ONE: [string, string, number[], string[]][] = [
  ['pull-up', 'Pull-up', [50, 100, 200], ['Pull-up 50', 'Pull-up 센추리온', 'Pull-up 200']],
  ['double-under', 'Double Under', [100, 300, 500], ['Jump Rope 100', 'Double Under 300', 'Jump Rope 마스터']],
  ['toes-to-bar', 'T2B', [50, 100], ['T2B 50', 'T2B 100']],
  ['handstand-push-up', 'HSPU', [30, 75], ['HSPU 30', 'HSPU 75']],
  ['muscle-up', 'Muscle-up', [10, 30], ['Muscle-up 10', 'Muscle-up 30']],
  ['bar-muscle-up', 'Bar Muscle-up', [10, 30], ['Bar Muscle-up 10', 'Bar Muscle-up 30']],
  ['rope-climb', 'Rope Climb', [10, 20], ['Rope 10', '스파이더맨']]
];
for (const [k, ko, steps, names] of ONE) series(`one-${k}`, '체조', steps, names, (v) => `한 번의 운동에서 ${ko} ${v}개`, (s) => s.oneMax[k] || 0);
series('distinct', '체조', [10, 20, 35, 50], ['다재다능', '동작 수집가', '만능 선수', '동작 도감 완성'], (v) => `서로 다른 동작 ${v}개 해보기`, (s) => s.moves.size);

// 엔진 (m, cal)
series('run', '엔진', [10000, 42195, 100000, 300000, 500000], ['10K 러너', '마라토너', '100K 러너', '300K 러너', '로드 워리어'], (v) => `Run 누적 ${n(v / 1000)}km`, (s) => s.dist.run || 0);
series('row', '엔진', [10000, 42195, 100000, 500000], ['Row 10K', 'Row 마라톤', 'Row 100K', '노 젓는 기계'], (v) => `Row 누적 ${n(v / 1000)}km`, (s) => s.dist.row || 0);
series('ski', '엔진', [10000, 42195, 100000], ['Ski 10K', 'Ski 마라톤', '설원의 왕'], (v) => `SkiErg 누적 ${n(v / 1000)}km`, (s) => s.dist.skierg || 0);
series('bike', '엔진', [500, 2000, 5000], ['Bike 500cal', 'Bike 2000cal', '지옥의 Bike'], (v) => `Assault·Echo Bike 누적 ${n(v)}cal`, (s) => (s.cal['assault-bike'] || 0) + (s.cal['echo-bike'] || 0));
series('onerun', '엔진', [5000, 10000, 21097], ['한 번에 5K', '한 번에 10K', '하프 마라토너'], (v) => `한 번의 운동에서 ${n(v / 1000)}km Run`, (s) => s.oneDist.run || 0);

// 볼륨 (누적 횟수)
const VOL: [string, string, number[], string[]][] = [
  ['wall-ball', 'Wall Ball', [1000, 5000, 10000, 30000], ['Wall Ball 1000', 'Wall Ball 장인', 'Wall Ball 1만', '벽을 부수는 자']],
  ['burpee', 'Burpee', [500, 2000, 10000], ['Burpee 500', 'Burpee 러버', 'Burpee 1만']],
  ['thruster', 'Thruster', [500, 2000, 5000], ['Thruster 500', 'Thruster 2000', 'Thruster 마스터']],
  ['kettlebell-swing', 'KB Swing', [1000, 5000], ['Swing 1000', 'Swing 머신']],
  ['box-jump', 'Box Jump', [1000, 5000], ['Jump 1000', '캥거루']],
  ['air-squat', 'Air Squat', [5000, 20000], ['Squat 5000', '하체 무한동력']],
  ['push-up', 'Push-up', [2000, 10000], ['Push-up 2000', 'Push-up 1만']],
  ['pull-up', 'Pull-up', [1000, 5000, 10000], ['Pull-up 1000', 'Pull-up 5000', 'Pull-up 1만']],
  ['double-under', 'Double Under', [5000, 20000], ['Double Under 5000', 'Jump Rope 2만']],
  ['toes-to-bar', 'T2B', [1000, 5000], ['T2B 1000', '코어 철판']]
];
for (const [k, ko, steps, names] of VOL) series(`vol-${k}`, '볼륨', steps, names, (v) => `${ko} 누적 ${n(v)}개`, (s) => s.reps[k] || 0);

// 하이록스
add({ id: 'hx-first', name: '하이록스 피니셔', cat: '하이록스', tier: 's', desc: '하이록스 레이스 완주 기록', test: (s) => s.races >= 1 });
add({ id: 'hx-sim', name: '시뮬레이터', cat: '하이록스', tier: 'b', desc: '하이록스 시뮬레이션 완주', test: (s) => s.sims >= 1 });
series('hx-races', '하이록스', [3, 5, 10], ['하이록스 3회', '하이록스 단골', '하이록스 베테랑'], (v) => `하이록스 레이스 ${v}번 완주`, (s) => s.races);
const HX_T = [7200, 6300, 5400, 4800, 4200, 3900];
HX_T.forEach((v, i) => add({ id: `hx-sub-${v}`, name: `서브 ${hm(v)}`, cat: '하이록스', tier: tierAt(i, HX_T.length), desc: `하이록스 ${hm(v)} 안에 완주`, test: (s) => (s.hyBest ?? 1e9) < v }));
STATION_KO.forEach((ko, i) => {
  const elite = (3900 * STATION_SHARE[i]) / 100;
  [[1.6, 's', `${ko} 통과`], [1.3, 'g', `${ko} 강자`], [1.1, 'p', `${ko} 킬러`]].forEach(([mu, tier, name]) => {
    const th = Math.round((elite * (mu as number)) / 5) * 5;
    add({ id: `hx-st-${i}-${mu}`, name: name as string, cat: '하이록스', tier: tier as Tier, desc: `${ko} 구간 ${mmss(th)} 안에 (남자 기준, 여자는 비율 보정)`, test: (s) => (s.station[i] ?? 1e9) <= th * hxAdj(s) });
  });
});
[[360, 's', '런 6분 페이스'], [300, 'g', '런 5분 페이스'], [240, 'l', '런 4분 페이스']].forEach(([sec, tier, name]) => add({ id: `hx-runs-${sec}`, name: name as string, cat: '하이록스', tier: tier as Tier, desc: `하이록스 8개 러닝 구간 모두 1km ${mmss(sec as number)} 안에`, test: (s) => s.runs.filter((x) => x !== undefined).length === 8 && s.runs.every((x) => x <= (sec as number)) }));
[[480, 's', '록스존 정리왕'], [300, 'g', '록스존 스프린터'], [210, 'l', '록스존 순간이동']].forEach(([sec, tier, name]) => add({ id: `hx-rz-${sec}`, name: name as string, cat: '하이록스', tier: tier as Tier, desc: `록스존 합계 ${mmss(sec as number)} 안에`, test: (s) => (s.rz ?? 1e9) <= (sec as number) }));
series('hybrid', '하이록스', [1, 4, 12], ['하이브리드', '하이브리드 애슬릿', '두 종목 지배자'], (v) => `크로스핏과 하이록스를 같은 주에 한 주가 ${v}번`, (s) => s.hybridWeeks);

// 평균 비교
[[50, 'b', '평균 돌파'], [25, 's', '상위 25%'], [10, 'g', '톱 텐'], [5, 'p', '상위 5%'], [1, 'l', '상위 1%']].forEach(([v, tier, name]) => add({ id: `avg-top-${v}`, name: name as string, cat: '평균 비교', tier: tier as Tier, desc: `평균과 비교의 아무 지표에서나 상위 ${v}% 안에`, test: (s) => s.compared > 0 && s.top <= (v as number) }));
add({ id: 'avg-3x25', name: '삼관왕', cat: '평균 비교', tier: 'p', desc: '평균과 비교 3개 지표에서 상위 25%', test: (s) => s.topCount25 >= 3, prog: (s) => [Math.min(3, s.topCount25), 3] });
add({ id: 'avg-all', name: '약점 없음', cat: '평균 비교', tier: 'l', desc: '기록 있는 지표 4개 이상이 모두 평균 이상', test: (s) => s.aboveAll });

// 미션 보상
series('m-week', '미션', [1, 4, 12, 26, 52], ['미션 입문', '미션 러너', '미션 헌터', '미션 마스터', '미션 레전드'], (v) => `한 종목의 주간 미션을 모두 깬 횟수 ${v}번`, (s) => s.missionWeeks);
series('m-month', '미션', [1, 3, 6, 12], ['월간 클리어', '월간 3관왕', '월간 반년', '월간 1년'], (v) => `한 종목의 월간 미션을 모두 깬 횟수 ${v}번`, (s) => s.missionMonths);
series('m-season', '미션', [1, 4], ['시즌 클리어', '시즌 1년 개근'], (v) => `한 종목의 시즌 미션을 모두 깬 횟수 ${v}번`, (s) => s.missionSeasons);

// 히든
const H = (id: string, name: string, tier: Tier, desc: string, test: (s: Stats) => boolean) => add({ id: `h-${id}`, name, cat: '히든', tier, desc, hidden: true, test });
H('early', '새벽반', 's', '오전 7시 전에 기록 10번', (s) => s.early >= 10);
H('late', '올빼미', 's', '밤 10시 넘어서 기록 10번', (s) => s.late >= 10);
H('monday', '월요병 없음', 's', '월요일에 운동 10번', (s) => s.monday >= 10);
H('weekend', '주말 전사', 's', '주말에 운동 20번', (s) => s.weekend >= 20);
H('jan1', '새해 첫 WOD', 'g', '1월 1일에 운동', (s) => s.jan1);
H('xmas', '산타도 WOD', 'g', '크리스마스에 운동', (s) => s.xmas);
H('revenge', '리벤지', 's', '같은 WOD를 다시 해서 기록 단축', (s) => s.revenge >= 1);
H('revenge10', '복수의 화신', 'p', '같은 WOD 재도전으로 기록 단축 10번', (s) => s.revenge >= 10);
H('cap', '캡 탈출', 'g', '타임캡에 걸렸던 WOD를 다음엔 끝내기', (s) => s.capEscape);
H('scaled', '스케일도 실력', 'b', '스케일로 10번', (s) => s.scaled >= 10);
H('team', '팀 플레이어', 's', '2인 팀 WOD 5번', (s) => s.team >= 5);
H('formats', '포맷 수집가', 's', 'For Time·AMRAP·EMOM·Tabata·근력 모두 해보기', (s) => s.formats >= 5);
H('long', '철인', 'g', '한 번에 90분 이상 운동', (s) => s.longMin >= 90);
H('burpee-hater', 'Burpee와 화해', 'g', 'Burpee 누적 3000개', (s) => (s.reps.burpee || 0) >= 3000);
H('murph5', '메모리얼 데이', 'p', 'Murph 5번 완주', (s) => (s.bench.murph?.done || 0) >= 5);
H('fran10', 'Fran 중독', 'g', 'Fran 10번 기록', (s) => (s.bench.fran?.done || 0) >= 10);
H('allround', '육각형', 'p', '근력·역도·체조·엔진 동작을 모두 각각 5번 이상', (s) => ['back-squat', 'snatch', 'pull-up', 'run'].every((k) => (s.reps[k] || 0) + (s.dist[k] ? 5 : 0) >= 5));
H('zero', '시작이 반', 'b', '앱을 깔고 첫 기록', (s) => s.total >= 1);

// 미션을 끄면 미션 수식어도 숨긴다
export const TITLES = T.filter((t) => (FEATURES.missions || t.cat !== '미션') && (FEATURES.hyrox || t.cat !== '하이록스') && (FEATURES.averages || t.cat !== '평균 비교'));

// 성별 보정: 벤치마크·하이록스 기준은 남자 값, 여자는 BENCH_ELITE 비율로
let curGender: 'm' | 'f' = 'm';
function genderAdj(_s: Stats, k: string) { const f = BENCH_ELITE_F[k], m = BENCH_ELITE_M[k]; return curGender === 'f' && f && m ? f / m : 1; }
function hxAdj(_s: Stats) { return curGender === 'f' ? 4320 / 3900 : 1; }

export function earnedTitles(ws: Workout[], p: Profile): { s: Stats; earned: Set<string> } {
  curGender = p.gender;
  const s = stats(ws, p);
  const earned = new Set<string>();
  for (const t of TITLES) { try { if (t.test(s)) earned.add(t.id); } catch { /* ignore */ } }
  return { s, earned };
}
export const titleById = (id?: string) => (id ? T.find((t) => t.id === id) : undefined);

// ---------- 미션 ----------
export type Period = 'week' | 'month' | 'season';
export type SportId = 'crossfit' | 'hyrox';
export const SPORTS: { id: SportId; ko: string; short: string }[] = [{ id: 'crossfit', ko: '크로스핏', short: 'CF' }, { id: 'hyrox', ko: '하이록스', short: 'HX' }];
type G = Partial<Record<Period, number>>;
interface MissionDef { id: string; text: string; sports: SportId[]; goal: Partial<Record<SportId, G>>; val: (ws: Workout[], before: Workout[]) => number }
const cnt = (ws: Workout[], f: (w: Workout) => boolean) => ws.filter(f).length;
const repsOf = (ws: Workout[], k: string) => ws.reduce((a, w) => a + (SKIP(w) ? 0 : (w.moves || []).filter((m) => m.key === k).reduce((x, m) => x + sumAmt(m.amount) * (w.format === '근력' ? 1 : w.sets || 1), 0)), 0);
const distOf = (ws: Workout[], keys: string[]) => ws.reduce((a, w) => a + (SKIP(w) ? 0 : (w.moves || []).filter((m) => keys.includes(m.key)).reduce((x, m) => x + sumAmt(m.amount) * (w.sets || 1), 0)), 0);
const BOTH: SportId[] = ['crossfit', 'hyrox'], CF: SportId[] = ['crossfit'], HX: SportId[] = ['hyrox'];
const HX_STATION_MOVES = ['skierg', 'sled-push', 'sled-pull', 'burpee-broad-jump', 'row', 'farmers-carry', 'sandbag-lunge', 'wall-ball'];
const MISSIONS: MissionDef[] = [
  // 두 종목 공통
  { id: 'n', text: '운동 {g}회 하기', sports: BOTH, goal: { crossfit: { week: 3, month: 12, season: 36 }, hyrox: { week: 2, month: 8, season: 24 } }, val: (ws) => ws.length },
  { id: 'days', text: '서로 다른 날 {g}일 운동', sports: BOTH, goal: { crossfit: { week: 3, month: 12, season: 40 }, hyrox: { week: 2, month: 8, season: 24 } }, val: (ws) => new Set(ws.map((w) => w.date)).size },
  { id: 'new', text: '안 해본 동작 {g}개 해보기', sports: BOTH, goal: { crossfit: { week: 1, month: 3, season: 5 }, hyrox: { week: 1, month: 2, season: 4 } }, val: (ws, before) => { const old = new Set(before.flatMap((w) => (w.moves || []).map((m) => m.key))); return new Set(ws.flatMap((w) => (w.moves || []).map((m) => m.key)).filter((k) => !old.has(k))).size; } },
  { id: 'pr', text: 'PR {g}번 세우기', sports: BOTH, goal: { crossfit: { week: 1, month: 3, season: 8 }, hyrox: { month: 1, season: 3 } }, val: (ws) => cnt(ws, (w) => w.pr) },
  { id: 'notes', text: '운동 메모 {g}개 남기기', sports: BOTH, goal: { crossfit: { week: 3, month: 10 }, hyrox: { week: 2, month: 6 } }, val: (ws) => cnt(ws, (w) => !!(w.good || w.bad || w.next || '').trim()) },
  { id: 'weekend', text: '주말에 운동 {g}번', sports: BOTH, goal: { crossfit: { week: 1, month: 4 }, hyrox: { week: 1, month: 3 } }, val: (ws) => cnt(ws, (w) => [0, 6].includes(new Date(w.date + 'T12:00:00').getDay())) },
  { id: 'again', text: '지난 운동 다시 하기 {g}번', sports: BOTH, goal: { crossfit: { week: 1, month: 3 }, hyrox: { month: 2 } }, val: (ws, before) => { const names = new Set(before.filter((w) => w.name && w.format !== '근력').map((w) => w.name.trim().toLowerCase())); return cnt(ws, (w) => !!w.name && names.has(w.name.trim().toLowerCase())); } },
  { id: 'long', text: '한 번에 {g}분 이상 운동', sports: BOTH, goal: { crossfit: { week: 30, month: 60 }, hyrox: { week: 45, month: 75 } }, val: (ws) => Math.max(0, ...ws.map((w) => w.durationMin || 0)) },
  // 크로스핏
  { id: 'n4', text: '운동 {g}회 하기', sports: CF, goal: { crossfit: { week: 4, month: 16 } }, val: (ws) => ws.length },
  { id: 'bench', text: '벤치마크 WOD {g}개 하기', sports: CF, goal: { crossfit: { week: 1, month: 3, season: 6 } }, val: (ws) => cnt(ws, (w) => !!findBench(w.name || '')) },
  { id: 'str', text: '근력 기록 {g}번 남기기', sports: CF, goal: { crossfit: { week: 1, month: 4, season: 10 } }, val: (ws) => cnt(ws, (w) => w.format === '근력') },
  { id: 'wb', text: '월볼 {g}개', sports: CF, goal: { crossfit: { week: 100, month: 500 } }, val: (ws) => repsOf(ws, 'wall-ball') },
  { id: 'burpee', text: '버피 {g}개', sports: CF, goal: { crossfit: { week: 100, month: 400 } }, val: (ws) => repsOf(ws, 'burpee') + repsOf(ws, 'bar-facing-burpee') },
  { id: 'pullup', text: '풀업 {g}개', sports: CF, goal: { crossfit: { week: 100, month: 500 } }, val: (ws) => repsOf(ws, 'pull-up') + repsOf(ws, 'chest-to-bar') },
  { id: 'rx', text: 'Rx로 {g}번', sports: CF, goal: { crossfit: { week: 2, month: 8, season: 24 } }, val: (ws) => cnt(ws, (w) => w.rx) },
  { id: 'formats', text: '서로 다른 포맷 {g}개 (For Time, AMRAP, EMOM 등)', sports: CF, goal: { crossfit: { week: 2, month: 4 } }, val: (ws) => new Set(ws.map((w) => w.format)).size },
  { id: 'oly', text: '스내치나 클린 들어간 운동 {g}번', sports: CF, goal: { crossfit: { week: 1, month: 4 } }, val: (ws) => cnt(ws, (w) => (w.moves || []).some((m) => /snatch|clean/.test(m.key))) },
  { id: 'girls', text: '서로 다른 Girls WOD {g}개', sports: CF, goal: { crossfit: { month: 2, season: 5 } }, val: (ws) => new Set(ws.map((w) => findBench(w.name || '')).filter((b) => b?.kind === 'Girl').map((b) => b!.name)).size },
  { id: 'hero', text: 'Hero WOD 완주', sports: CF, goal: { crossfit: { month: 1, season: 1 } }, val: (ws) => cnt(ws, (w) => findBench(w.name || '')?.kind === 'Hero') },
  // 하이록스
  { id: 'run', text: '러닝 {g}km', sports: HX, goal: { hyrox: { week: 5, month: 20, season: 60 } }, val: (ws) => Math.floor(distOf(ws, ['run']) / 1000) },
  { id: 'sled', text: '슬레드 훈련 {g}번', sports: HX, goal: { hyrox: { week: 1, month: 4, season: 10 } }, val: (ws) => cnt(ws, (w) => (w.moves || []).some((m) => m.key === 'sled-push' || m.key === 'sled-pull')) },
  { id: 'stations', text: '하이록스 스테이션 동작 {g}종류', sports: HX, goal: { hyrox: { week: 3, month: 6, season: 8 } }, val: (ws) => new Set(ws.flatMap((w) => (w.moves || []).map((m) => m.key)).filter((k) => HX_STATION_MOVES.includes(k))).size },
  { id: 'erg', text: '로잉·스키 합계 {g}m', sports: HX, goal: { hyrox: { week: 2000, month: 10000, season: 30000 } }, val: (ws) => distOf(ws, ['row', 'skierg']) },
  { id: 'hwb', text: '월볼 {g}개', sports: HX, goal: { hyrox: { week: 100, month: 400 } }, val: (ws) => repsOf(ws, 'wall-ball') },
  { id: 'bbj', text: '버피 브로드 점프 {g}m', sports: HX, goal: { hyrox: { week: 80, month: 320 } }, val: (ws) => distOf(ws, ['burpee-broad-jump']) },
  { id: 'carry', text: '파머스 캐리·샌드백 런지 {g}번', sports: HX, goal: { hyrox: { week: 1, month: 4 } }, val: (ws) => cnt(ws, (w) => (w.moves || []).some((m) => m.key === 'farmers-carry' || m.key === 'sandbag-lunge' || m.key === 'sandbag-carry')) },
  { id: 'sim', text: '하이록스 시뮬레이션이나 레이스 완주', sports: HX, goal: { hyrox: { month: 1, season: 1 } }, val: (ws) => cnt(ws, (w) => (w.splits?.length || 0) >= 16 || /레이스|race|시뮬|대회/i.test(w.name || '')) }
];
const COUNT: Record<Period, number> = { week: 3, month: 2, season: 2 };

function hash(str: string) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
export function periodKey(p: Period, date: string): string {
  if (p === 'week') return weekStart(date);
  if (p === 'month') return date.slice(0, 7);
  const m = Number(date.slice(5, 7)); return `${date.slice(0, 4)}-S${Math.ceil(m / 3)}`;
}
export function periodRange(p: Period, key: string): [string, string] {
  if (p === 'week') { const e = new Date(new Date(key + 'T12:00:00').getTime() + 6 * 86400000); return [key, e.toISOString().slice(0, 10)]; }
  if (p === 'month') { const [y, m] = key.split('-').map(Number); const last = new Date(y, m, 0).getDate(); return [`${key}-01`, `${key}-${String(last).padStart(2, '0')}`]; }
  const [y, s] = key.split('-S').map(Number); const m0 = (s - 1) * 3 + 1, m1 = m0 + 2; const last = new Date(y, m1, 0).getDate();
  return [`${y}-${String(m0).padStart(2, '0')}-01`, `${y}-${String(m1).padStart(2, '0')}-${String(last).padStart(2, '0')}`];
}
export interface Mission { id: string; text: string; cur: number; goal: number; done: boolean }
export function missionsFor(p: Period, key: string, all: Workout[], sport: SportId): Mission[] {
  const pool = MISSIONS.filter((m) => m.sports.includes(sport) && m.goal[sport]?.[p] !== undefined);
  const picked = [...pool].sort((a, b) => hash(key + sport + a.id) - hash(key + sport + b.id)).filter((m, i, arr) => !(m.id === 'n4' && arr.slice(0, i).some((x) => x.id === 'n')) && !(m.id === 'n' && arr.slice(0, i).some((x) => x.id === 'n4'))).slice(0, COUNT[p]);
  const [a, b] = periodRange(p, key);
  const mine = all.filter((w) => w.sport === sport);
  const inP = mine.filter((w) => w.date >= a && w.date <= b), before = mine.filter((w) => w.date < a);
  return picked.map((m) => { const goal = m.goal[sport]![p]!, cur = m.val(inP, before); return { id: m.id, text: m.text.replace('{g}', goal.toLocaleString('ko-KR')), cur: Math.min(goal, cur), goal, done: cur >= goal }; });
}
// 종목별로 지난 기간들의 미션 결과 (XP 계산에도 씀)
export function missionRecord(ws: Workout[], sport: SportId) {
  const out = { week: { done: 0, full: 0 }, month: { done: 0, full: 0 }, season: { done: 0, full: 0 } } as Record<Period, { done: number; full: number }>;
  const mine = ws.filter((w) => w.sport === sport);
  for (const p of ['week', 'month', 'season'] as Period[]) {
    for (const k of new Set(mine.map((w) => periodKey(p, w.date)))) { const ms = missionsFor(p, k, ws, sport), d = ms.filter((m) => m.done).length; out[p].done += d; if (d === ms.length && ms.length) out[p].full++; }
  }
  return out;
}
function missionHistory(ws: Workout[]) {
  const out = { weeks: 0, months: 0, seasons: 0 };
  for (const sp of SPORTS) { const r = missionRecord(ws, sp.id); out.weeks += r.week.full; out.months += r.month.full; out.seasons += r.season.full; }
  return out;
}

