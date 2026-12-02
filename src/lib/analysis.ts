import type { Workout } from './db';
import { findMove } from './movements';
import { findBench } from './benchmarks';
import { scoreOf } from './util';
import { FEATURES } from './features';
import { allEfforts, CARDIO, effortScore, isCardioKey, isSprint, paceText, wodSeconds } from './cardio';
import { LADDERS, ladderTop } from './skills';

// 운동 기록만으로 폰 안에서 계산하는 강점·약점 분석 (대략적인 지표)

// 2026-12-01 Jay: 크로스핏 3영역을 각각 둘로 나눈 6축 (A안)
export type Domain = 'STRENGTH' | 'OLYMPIC' | 'GYMNASTICS' | 'PULL' | 'PUSH' | 'SPRINT' | 'ENDURANCE' | 'HYROX';
export const DOMAINS: Domain[] = (['STRENGTH', 'OLYMPIC', 'GYMNASTICS', 'PULL', 'PUSH', 'SPRINT', 'ENDURANCE', 'HYROX'] as Domain[]).filter((d) =>
  (FEATURES.hyrox || d !== 'HYROX') && (FEATURES.splitGym ? d !== 'GYMNASTICS' : d !== 'PULL' && d !== 'PUSH') && (FEATURES.splitCardio || d !== 'SPRINT'));
// 합친 축: PULL·PUSH → GYMNASTICS, SPRINT → ENDURANCE(심폐지구력)
// 화면에 보이는 축 이름: 합친 심폐지구력은 ENGINE
export const axisName = (d: Domain): string => (d === 'ENDURANCE' && !FEATURES.splitCardio ? 'ENGINE' : d);
export const norm = (d: Domain): Domain => (!FEATURES.splitCardio && d === 'SPRINT' ? 'ENDURANCE' : !FEATURES.splitGym && (d === 'PULL' || d === 'PUSH') ? 'GYMNASTICS' : d);
export const GROUPS: { name: string; axes: Domain[] }[] = ([
  { name: 'WEIGHTLIFTING', axes: ['STRENGTH', 'OLYMPIC'] },
  { name: 'GYMNASTICS', axes: ['GYMNASTICS', 'PULL', 'PUSH'] },
  { name: 'MONOSTRUCTURAL', axes: ['SPRINT', 'ENDURANCE'] }
] as { name: string; axes: Domain[] }[]).map((g) => ({ ...g, axes: g.axes.filter((d) => DOMAINS.includes(d)) })).filter((g) => g.axes.length);
export const groupOf = (d: Domain) => GROUPS.findIndex((g) => g.axes.includes(d));
export const DOMAIN_DESC: Record<Domain, string> = {
  STRENGTH: '무게를 천천히 이기는 힘. Squat·Deadlift·Press·Thruster·Wall Ball',
  OLYMPIC: '빠르게 들어 올리는 폭발력. Snatch·Clean·Jerk·DB Snatch',
  GYMNASTICS: '맨몸 기술과 반복. Pull-up·C2B·Muscle-up·T2B·HSPU·Dip·Burpee·Box Jump·Pistol',
  PULL: '당기기·매달리기·코어. Pull-up·C2B·Muscle-up·T2B·Rope',
  PUSH: '밀기·물구나무·맨몸 하체. HSPU·Dip·Push-up·Burpee·Box Jump·Pistol',
  SPRINT: '짧고 센 유산소. 1km 이하 Run·Row·Ski, 30cal 이하, 줄넘기, 12분 안의 와드',
  ENDURANCE: FEATURES.splitCardio ? '길게 버티는 유산소. 1km 넘는 Run·Row·Ski, Swim, 12분 넘는 와드' : '심폐지구력. Run·Row·Ski·Bike·줄넘기 페이스와 거리, 와드 속도',
  HYROX: '슬레드·캐리·런지 등 하이록스 스테이션'
};

const ax = (d: Domain, keys: string) => Object.fromEntries(keys.split(' ').map((k) => [k, d]));
const DOMAIN_OF: Record<string, Domain> = {
  ...ax('STRENGTH', 'back-squat front-squat overhead-squat deadlift sumo-deadlift romanian-deadlift good-morning strict-press push-press bench-press thruster dumbbell-thruster wall-ball goblet-squat kettlebell-swing russian-kettlebell-swing sumo-deadlift-high-pull sandbag-lunge overhead-lunge front-rack-lunge dumbbell-lunge dumbbell-box-step-over dumbbell-deadlift dumbbell-front-squat dumbbell-push-press turkish-get-up d-ball-over-shoulder sandbag-clean farmers-carry sandbag-carry yoke-carry sled-push sled-pull'),
  ...ax('OLYMPIC', 'snatch power-snatch hang-snatch hang-power-snatch clean power-clean hang-clean hang-power-clean clean-jerk cluster push-jerk split-jerk shoulder-to-overhead ground-to-overhead dumbbell-snatch dumbbell-clean dumbbell-clean-jerk devil-press man-maker'),
  ...ax('PULL', 'ring-row jumping-pull-up strict-pull-up pull-up chest-to-bar bar-muscle-up muscle-up rope-climb legless-rope-climb pegboard hanging-knee-raise knees-to-elbow toes-to-bar sit-up ghd-sit-up v-up hollow-rock l-sit back-extension'),
  ...ax('PUSH', 'push-up hand-release-push-up ring-dip wall-walk handstand-hold handstand-push-up strict-hspu handstand-walk burpee bar-facing-burpee burpee-box-jump-over burpee-broad-jump box-jump box-jump-over box-step-up air-squat pistol walking-lunge')
};
// 유산소는 길이에 따라 SPRINT/ENDURANCE: 한 번의 노력 크기, 섞인 와드면 와드 길이(12분)로 나눈다
function domainOf(key: string, w: Workout, amount: number): Domain | undefined {
  if (!isCardioKey(key)) return DOMAIN_OF[key] && norm(DOMAIN_OF[key]);
  if (w.moves.length === 1 || w.format === CARDIO) return norm(isSprint(key, amount) ? 'SPRINT' : 'ENDURANCE');
  const sec = wodSeconds(w);
  return norm(sec === null ? (isSprint(key, amount) ? 'SPRINT' : 'ENDURANCE') : sec <= 720 ? 'SPRINT' : 'ENDURANCE');
}
export const axisOfMove = (key: string): Domain | undefined => { const d = DOMAIN_OF[key] || (isCardioKey(key) ? 'SPRINT' : undefined); return d && norm(d); };

// 무게 기준(lb, 남/여): 이 무게를 들면 100점에 가까움
const ELITE_LB: Record<string, [number, number]> = {
  'back-squat': [405, 275], 'front-squat': [335, 225], 'overhead-squat': [275, 185], deadlift: [500, 335], 'strict-press': [185, 120], 'bench-press': [315, 185], 'push-press': [265, 175],
  snatch: [235, 160], 'power-snatch': [205, 140], clean: [300, 205], 'power-clean': [275, 185], 'clean-jerk': [300, 205], 'push-jerk': [285, 195],
  thruster: [225, 155], 'kettlebell-swing': [70, 53], 'dumbbell-snatch': [100, 70], 'sandbag-lunge': [100, 70], 'farmers-carry': [150, 100], 'sled-push': [400, 300], 'sled-pull': [300, 200],
  'sumo-deadlift': [500, 335], 'romanian-deadlift': [405, 275], 'good-morning': [225, 155], 'dumbbell-thruster': [70, 50], 'goblet-squat': [100, 70], 'russian-kettlebell-swing': [88, 62], 'sumo-deadlift-high-pull': [135, 95],
  'overhead-lunge': [185, 125], 'front-rack-lunge': [225, 155], 'dumbbell-lunge': [70, 50], 'dumbbell-box-step-over': [70, 50], 'dumbbell-deadlift': [100, 70], 'dumbbell-front-squat': [70, 50], 'dumbbell-push-press': [70, 50],
  'turkish-get-up': [88, 62], 'd-ball-over-shoulder': [150, 100], 'sandbag-clean': [150, 100], 'wall-ball': [30, 20],
  'hang-snatch': [215, 145], 'hang-power-snatch': [185, 125], 'hang-clean': [275, 185], 'hang-power-clean': [255, 175], cluster: [225, 155], 'split-jerk': [300, 205], 'shoulder-to-overhead': [275, 185], 'ground-to-overhead': [225, 155],
  'dumbbell-clean': [100, 70], 'dumbbell-clean-jerk': [100, 70], 'devil-press': [70, 50], 'man-maker': [70, 50]
};
// 한 번의 운동에서 소화한 개수 기준
const ELITE_REPS: Record<string, number> = {
  'pull-up': 100, 'chest-to-bar': 75, 'toes-to-bar': 75, 'knees-to-elbow': 75, 'handstand-push-up': 75, 'muscle-up': 30, 'bar-muscle-up': 30, 'ring-dip': 75, 'rope-climb': 15, pistol: 50, 'double-under': 300,
  'wall-ball': 150, burpee: 100, 'bar-facing-burpee': 75, 'box-jump': 100, 'box-jump-over': 75, 'walking-lunge': 100, 'air-squat': 300, 'sit-up': 150, 'ghd-sit-up': 75, 'push-up': 150, thruster: 75, 'kettlebell-swing': 100, 'dumbbell-snatch': 75,
  'ring-row': 100, 'jumping-pull-up': 100, 'strict-pull-up': 50, 'legless-rope-climb': 10, pegboard: 10, 'hanging-knee-raise': 100, 'v-up': 100, 'hollow-rock': 150, 'back-extension': 100,
  'hand-release-push-up': 100, 'wall-walk': 30, 'strict-hspu': 50, 'burpee-box-jump-over': 75, 'box-step-up': 100, 'triple-under': 100
};
// 거리(m)·칼로리 기준
const ELITE_VOL: Record<string, number> = { run: 5000, row: 5000, skierg: 3000, 'bike-erg': 10000, 'assault-bike': 100, 'echo-bike': 100, 'single-under': 500, 'handstand-walk': 100, 'sandbag-carry': 400, 'farmers-carry': 400, 'burpee-broad-jump': 160, 'sled-push': 100, 'sled-pull': 100 };

// 벤치마크 기준 기록 [남, 여] (초 또는 AMRAP 라운드)와 영역
const BENCH_ELITE: Record<string, { d: Domain; v: [number, number] }> = {
  fran: { d: 'SPRINT', v: [150, 180] }, diane: { d: 'PUSH', v: [150, 180] }, elizabeth: { d: 'OLYMPIC', v: [210, 240] }, karen: { d: 'STRENGTH', v: [360, 420] },
  annie: { d: 'SPRINT', v: [420, 450] }, jackie: { d: 'SPRINT', v: [360, 420] }, helen: { d: 'ENDURANCE', v: [450, 510] }, nancy: { d: 'ENDURANCE', v: [660, 720] }, kelly: { d: 'ENDURANCE', v: [1200, 1320] },
  murph: { d: 'ENDURANCE', v: [2100, 2400] }, dt: { d: 'OLYMPIC', v: [420, 480] }, grace: { d: 'OLYMPIC', v: [105, 120] }, isabel: { d: 'OLYMPIC', v: [105, 120] }, amanda: { d: 'PULL', v: [360, 420] },
  cindy: { d: 'PULL', v: [30, 28] }, mary: { d: 'PUSH', v: [20, 17] }, chelsea: { d: 'PULL', v: [30, 30] }
};
const SHORT_BENCH = ['fran', 'grace', 'isabel', 'diane', 'elizabeth', 'karen', 'annie', 'amanda'];
const LONG_BENCH = ['murph', 'cindy', 'chelsea', 'helen', 'kelly', 'nancy', 'mary', 'dt'];

// 일반 와드 페이스: 상위권 선수가 동작 하나(개·m·cal)에 쓰는 대략적인 초 (남자 기준)
const ELITE_SEC: Record<string, number> = {
  'pull-up': 1.5, 'chest-to-bar': 1.9, 'toes-to-bar': 1.9, 'knees-to-elbow': 1.7, 'handstand-push-up': 2.5, 'muscle-up': 5, 'bar-muscle-up': 4, 'ring-dip': 2, 'rope-climb': 15, pistol: 2.5, 'double-under': 0.45, 'single-under': 0.35, 'handstand-walk': 1,
  'wall-ball': 2.3, burpee: 3.2, 'bar-facing-burpee': 3.8, 'box-jump': 2.2, 'box-jump-over': 3, 'walking-lunge': 1.5, 'air-squat': 1.1, 'sit-up': 1.3, 'ghd-sit-up': 2, 'push-up': 1.3,
  thruster: 2.4, 'kettlebell-swing': 1.8, 'dumbbell-snatch': 2.2,
  deadlift: 2, clean: 3, 'power-clean': 3, snatch: 3.5, 'power-snatch': 3, 'clean-jerk': 4.5, 'push-jerk': 2.5, 'push-press': 2.2, 'strict-press': 2.5, 'front-squat': 2.5, 'back-squat': 2.5, 'overhead-squat': 2.5, 'bench-press': 2,
  run: 0.21, row: 0.19, skierg: 0.21, 'bike-erg': 0.09,
  'strict-pull-up': 2.5, 'jumping-pull-up': 1.2, 'ring-row': 1.5, 'hand-release-push-up': 1.8, 'strict-hspu': 3.5, 'wall-walk': 12, 'burpee-box-jump-over': 5, 'box-step-up': 2, 'v-up': 1.6, 'hanging-knee-raise': 1.5, 'triple-under': 0.8,
  'hang-power-clean': 2.5, 'hang-clean': 3, 'hang-power-snatch': 2.8, 'hang-snatch': 3.2, 'split-jerk': 3, 'shoulder-to-overhead': 2.5, 'ground-to-overhead': 3.5, 'sumo-deadlift-high-pull': 2, 'dumbbell-thruster': 2.2,
  'dumbbell-clean': 2.2, 'dumbbell-clean-jerk': 3, 'devil-press': 5, 'goblet-squat': 2, 'russian-kettlebell-swing': 1.6, 'dumbbell-box-step-over': 3, 'dumbbell-lunge': 2, 'front-rack-lunge': 2.2, 'overhead-lunge': 2.5, cluster: 4
};
const ELITE_SEC_CAL: Record<string, number> = { row: 3, skierg: 3.5, 'bike-erg': 2.5, 'row-cal-': 3, 'skierg-cal-': 3.5, 'bike-erg-cal-': 2.5, 'assault-bike': 2.5, 'echo-bike': 2.5 };

// 와드 하나를 상위권 페이스와 비교: 점수(0~100)와 영역별 시간 비중
export function wodPace(w: Workout, gender: 'm' | 'f'): { score: number; share: Partial<Record<Domain, number>> } | null {
  if (w.format !== 'For Time' && w.format !== 'AMRAP') return null;
  if (w.moves.length === 1 && isCardioKey(w.moves[0].key)) return null; // 유산소 하나만: 페이스로 따로 계산
  if (w.capped || (w.team || 1) > 1 || !w.result || !w.moves.length) return null;
  let roundSec = 0, roundUnits = 0; const byD: Partial<Record<Domain, number>> = {};
  for (const m of w.moves) {
    const n = repsOf(m.amount); const d = domainOf(m.key, w, n); const per = m.kind === 'c' ? ELITE_SEC_CAL[m.key] : ELITE_SEC[m.key];
    if (!d || !per || !n) return null; // 모르는 동작이 있으면 페이스를 믿기 어려워서 뺀다
    roundSec += per * n; roundUnits += n; byD[d] = (byD[d] || 0) + per * n;
  }
  if (roundSec < 30) return null;
  const sx = gender === 'f' ? 1.15 : 1, oh = 0.88; // 여자 보정, 쉬는 시간 포함 상위권 효율
  const s = scoreOf(w.format, w.result); if (!s) return null;
  let sc: number;
  if (w.format === 'For Time') {
    if (s.higher || s.v >= 1e6 || s.v < 30) return null;
    sc = ((roundSec * (w.sets || 1) * sx) / oh / s.v) * 100;
  } else {
    if (!w.capMin) return null;
    const mine = Math.floor(s.v / 10000) + (s.v % 10000) / roundUnits;
    const elite = (w.capMin * 60 * oh) / (roundSec * sx);
    sc = (mine / elite) * 100;
  }
  if (!w.rx) sc *= 0.85;
  const share: Partial<Record<Domain, number>> = {};
  for (const [d, v] of Object.entries(byD)) share[d as Domain] = v! / roundSec;
  return { score: Math.min(100, sc), share };
}

export interface Item { key: string; name: string; domain: Domain; score: number; note: string; count: number }
export interface Analysis { domains: { d: Domain; score: number | null; items: Item[] }[]; overall: number | null; type: AthleteType; tags: string[]; strong?: Domain; weak?: Domain; total: number }
export interface AthleteType { name: string; en: string; desc: string }

const clamp = (x: number) => Math.max(0, Math.min(100, Math.round(x)));
function repsOf(amount: string): number { const ns = amount.match(/\d+/g); return ns ? ns.map(Number).reduce((a, b) => a + b, 0) : 0; }
function maxLb(s?: string): number { const ns = (s || '').match(/\d+(\.\d+)?/g); return ns ? Math.max(...ns.map(Number)) : 0; }
const hrs = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function analyze(ws: Workout[], gender: 'm' | 'f'): Analysis {
  if (!FEATURES.hyrox) ws = ws.filter((w) => w.sport !== 'hyrox');
  const g = gender === 'f' ? 1 : 0;
  const acc = new Map<string, { domain: Domain; name: string; best: number; lb: number; vol: number; count: number; note: string }>();
  const get = (key: string, name: string, d0: Domain) => { const domain = norm(d0); let a = acc.get(key); if (!a) { a = { domain, name, best: 0, lb: 0, vol: 0, count: 0, note: '' }; acc.set(key, a); } return a; };

  for (const w of ws) {
    const rounds = w.format === 'AMRAP' ? Math.max(1, Number((w.result.match(/^\d+/) || ['1'])[0])) : (w.sets || 1);
    for (const m of w.moves) {
      const one = repsOf(m.amount), domain = domainOf(m.key, w, one); if (!domain) continue;
      const n = one * rounds;
      if (isCardioKey(m.key) && !m.key.endsWith('-under')) {
        // 유산소 거리: 길게 버틴 양만 ENDURANCE에. 속도는 아래 페이스로
        if (domain !== 'ENDURANCE' || w.format === CARDIO || w.moves.length === 1) continue;
        const a = get(m.key, (findMove(m.key)?.en || m.name) + ' 거리', 'ENDURANCE'); a.count++;
        if (n > a.vol) a.vol = n;
        continue;
      }
      const a = get(m.key, findMove(m.key)?.en || m.name, domain); a.count++;
      const lb = maxLb(m.kg); if (lb > a.lb) a.lb = lb;
      if (n > a.vol) a.vol = n;
    }
    // 근력 기록(1RM 등): 이름에 동작명이 들어간 경우
    if (w.format === '근력' && w.result) {
      const mv = w.moves[0] && findMove(w.moves[0].key);
      if (mv && DOMAIN_OF[mv.key]) { const a = get(mv.key, mv.en, DOMAIN_OF[mv.key]); const v = maxLb(w.result); if (v > a.lb) a.lb = v; }
    }
    // 일반 와드 결과(시간·라운드): 비중 20% 이상인 영역에 "와드 페이스" 점수
    const b = findBench(w.name);
    const pace = !b ? wodPace(w, gender) : null;
    if (pace) for (const [d, sh] of Object.entries(pace.share)) {
      if (sh! < 0.2) continue;
      const a = get('wod:' + d, '와드 페이스', d as Domain); a.count++;
      if (pace.score > a.best) { a.best = pace.score; a.note = `${w.name || w.format} ${w.result}`; }
    }
    // 벤치마크
    const be = b && BENCH_ELITE[b.name.toLowerCase()];
    if (b && be && w.result && (w.sets || 1) === (b.sets || 1)) {
      const s = scoreOf(w.format, w.result);
      if (s && s.v < 1e6) {
        const elite = be.v[g];
        const sc = s.higher ? (Math.floor(s.v / 10000) / elite) * 100 : (elite / s.v) * 100;
        const a = get('bench:' + b.name, `${b.name} (벤치마크)`, be.d); a.count++;
        if (sc > a.best) { a.best = sc; a.note = w.result; }
      }
    }
    // 하이록스 구간
    for (const sp of w.splits || []) {
      if (sp.label === 'Roxzone') continue;
      const isRun = sp.label.startsWith('Run');
      const key = isRun ? 'hx:run' : 'hx:' + sp.label;
      const a = get(key, isRun ? '하이록스 러닝 (1km)' : sp.label, isRun ? 'ENDURANCE' : 'HYROX');
      a.count++;
      // 엘리트 기준: 남 1:05:00, 여 1:12:00 완주의 구간 비율
      const eliteTotal = g ? 4320 : 3900;
      const share = isRun ? 6.2 : ({ 'SkiErg 1000m': 5.6, 'Sled Push 50m': 4.6, 'Sled Pull 50m': 5.9, 'Burpee Broad Jump 80m': 6.8, 'Row 1000m': 5.8, 'Farmers Carry 200m': 2.6, 'Sandbag Lunges 100m': 5.4, 'Wall Balls 100': 6.3 } as Record<string, number>)[sp.label] || 6;
      const sc = ((eliteTotal * share) / 100 / sp.sec) * 100;
      if (sc > a.best) { a.best = sc; a.note = hrs(sp.sec); }
    }
  }

  // 유산소 페이스 (CARDIO 기록, 유산소 하나만 있는 For Time)
  for (const e of allEfforts(ws)) {
    const d: Domain = e.sprint ? 'SPRINT' : 'ENDURANCE';
    const a = get(`pace:${e.mod.id}${e.cal ? '-cal' : ''}:${norm(d)}`, `${e.mod.label}${e.cal ? ' CAL' : ''} 페이스`, d); a.count++;
    const sc = effortScore(e, gender);
    if (sc > a.best) { a.best = sc; a.note = `${paceText(e)}`; }
  }
  // 체조 기술 단계
  for (const l of LADDERS) {
    const top = ladderTop(ws, l); if (!top) continue;
    const a = get('skill:' + l.id, `${l.title} 단계`, l.axis); a.count++;
    a.best = top.rung.score; a.note = top.rung.name;
  }

  const items: Item[] = [];
  for (const [key, a] of acc) {
    let score = a.best, note = a.note;
    if (!key.includes(':')) {
      const parts: number[] = [];
      if (ELITE_LB[key] && a.lb) { parts.push((a.lb / ELITE_LB[key][g]) * 100); note = `최고 ${a.lb}lb`; }
      if (ELITE_REPS[key] && a.vol) { parts.push((a.vol / ELITE_REPS[key]) * 100); if (!note) note = `한 번에 최대 ${a.vol}개`; }
      if (ELITE_VOL[key] && a.vol) { parts.push((a.vol / ELITE_VOL[key]) * 100); if (!note) note = `한 번에 최대 ${a.vol}${findMove(key)?.kind === 'c' ? 'cal' : 'm'}`; }
      if (!parts.length) continue;
      score = Math.max(...parts) * 0.85 + Math.min(15, a.count * 3); // 자주 할수록 약간 가산
    }
    items.push({ key, name: a.name, domain: a.domain, score: clamp(score), note: note + ` · ${a.count}회`, count: a.count });
  }

  const domains = DOMAINS.map((d) => {
    const its = items.filter((i) => i.domain === d).sort((a, b) => b.score - a.score);
    // 상위 동작 위주(최대 5개) 평균
    const top = its.slice(0, 5);
    return { d, items: its, score: top.length ? clamp(top.reduce((s, i) => s + i.score, 0) / top.length) : null };
  });
  const have = domains.filter((x) => x.score !== null) as { d: Domain; score: number; items: Item[] }[];
  const overall = have.length ? clamp(have.reduce((s, x) => s + x.score, 0) / have.length) : null;
  const sorted = [...have].sort((a, b) => b.score - a.score);
  const strong = sorted[0]?.d, weak = sorted.length > 1 ? sorted[sorted.length - 1].d : undefined;

  const sc = (d: Domain) => domains.find((x) => x.d === d)?.score ?? -1;
  const benchAvg = (names: string[]) => { const v = items.filter((i) => i.key.startsWith('bench:') && names.includes(i.key.slice(6).toLowerCase())).map((i) => i.score); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; };
  const shortB = benchAvg(SHORT_BENCH), longB = benchAvg(LONG_BENCH);

  const type = pickType({ sc, sorted, overall, total: ws.length, shortB, longB });
  const tags: string[] = [];
  if (shortB !== null && longB !== null) tags.push(shortB - longB > 12 ? '스프린터' : longB - shortB > 12 ? '디젤 엔진' : '페이스 균형');
  const grp = (i: number) => { const v = GROUPS[i].axes.map(sc).filter((x) => x >= 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : -1; };
  if (grp(0) >= 0 && grp(1) >= 0) tags.push(grp(1) > grp(0) + 15 ? '맨몸 강자' : grp(0) > grp(1) + 15 ? '바벨 선호' : '');
  if (FEATURES.hyrox && ws.filter((w) => w.sport === 'hyrox').length >= 2) tags.push('하이록스 러너');
  const recent = ws.filter((w) => Date.now() - new Date(w.date).getTime() < 28 * 86400000).length;
  if (recent >= 16) tags.push('주 4회 이상 꾸준러');

  return { domains, overall, type, tags: tags.filter(Boolean), strong, weak, total: ws.length };
}

function pickType({ sc, sorted, overall, total, shortB, longB }: { sc: (d: Domain) => number; sorted: { d: Domain; score: number }[]; overall: number | null; total: number; shortB: number | null; longB: number | null }): AthleteType {
  if (total < 5 || sorted.length < 3) return { name: '루키', en: 'Rookie', desc: '아직 기록이 적어요. 5번 이상 기록하면 성향이 더 정확해져요.' };
  const top = sorted[0], spread = top.score - sorted[sorted.length - 1].score;
  if (overall! >= 75 && spread <= 20) return { name: '파이어브리더', en: 'Firebreather', desc: '모든 영역이 높고 고르게 강해요. 어떤 WOD가 나와도 겁먹지 않는 타입.' };
  if (spread <= 15) return { name: '육각형 올라운더', en: 'All-rounder', desc: '약점 없이 고르게 발달했어요. 크로스핏이 추구하는 "GPP" 그 자체.' };
  const two = (a: Domain, b: Domain) => sc(a) >= 0 && sc(b) >= 0 && sorted.slice(0, 2).every((x) => x.d === a || x.d === b);
  if (two('STRENGTH', 'OLYMPIC')) return { name: '바벨 몬스터', en: 'Barbell Monster', desc: '바벨만 보면 신나는 타입. 무거운 WOD에서 순위를 끌어올려요.' };
  if (two('GYMNASTICS', 'ENDURANCE')) return { name: '메트콘 머신', en: 'Metcon Machine', desc: '맨몸 동작을 쉬지 않고 이어 가는 타입. 체조와 유산소가 섞인 메트콘에서 빛나요.' };
  if (two('GYMNASTICS', 'OLYMPIC')) return { name: '컴플리트 애슬릿', en: 'Complete Athlete', desc: '바벨 기술과 맨몸 기술이 모두 좋아요. 스킬이 많은 WOD가 기회.' };
  if (two('PULL', 'PUSH')) return { name: '짐내스트', en: 'Gymnast', desc: '당기고 미는 맨몸 기술이 모두 좋아요. 체조가 많은 WOD가 기회.' };
  if (two('SPRINT', 'ENDURANCE')) return { name: '엔진', en: 'Engine', desc: '짧게도 길게도 숨이 강한 타입. Run·Row가 들어가면 앞서 나가요.' };
  if (two('STRENGTH', 'ENDURANCE')) return { name: '하이브리드 애슬릿', en: 'Hybrid Athlete', desc: '무게도 들고 오래 달리기도 하는 타입. ' + (FEATURES.hyrox ? '하이록스에 특히 잘 맞아요.' : '고중량 섞인 긴 WOD에 강해요.') };
  if (two('SPRINT', 'PULL') || two('SPRINT', 'PUSH')) return { name: '메트콘 머신', en: 'Metcon Machine', desc: '맨몸 동작을 빠르게 몰아치는 타입. 짧고 강한 메트콘에서 빛나요.' };
  if (two('OLYMPIC', 'SPRINT')) return { name: '파워 스프린터', en: 'Power Sprinter', desc: '폭발력과 스피드가 무기. Grace·Fran 같은 짧은 WOD에 강해요.' };
  if (two('ENDURANCE', 'HYROX')) return { name: '하이록스 레이서', en: 'HYROX Racer', desc: '달리고 밀고 끄는 데 최적화된 몸. 대회 페이스 관리가 무기예요.' };
  if (shortB !== null && longB !== null && shortB - longB > 15) return { name: '스프린터', en: 'Sprinter', desc: '짧고 강한 WOD(Fran·Grace)에 강해요. 긴 WOD에선 페이스 조절이 숙제.' };
  if (shortB !== null && longB !== null && longB - shortB > 15) return { name: '디젤', en: 'Diesel', desc: '시작은 조용하지만 끝까지 같은 속도로 가는 타입. Murph 같은 긴 WOD에 강해요.' };
  const byTop: Record<Domain, AthleteType> = {
    STRENGTH: sc('ENDURANCE') >= 0 && sc('ENDURANCE') < 40 ? { name: '그라인더', en: 'Grinder', desc: '힘은 넘치지만 긴 유산소가 숙제. 무거운 WOD를 묵묵히 갈아내는 타입.' } : { name: '파워리프터형', en: 'Powerlifter', desc: 'Squat·Deadlift 같은 최대 근력이 무기예요.' },
    OLYMPIC: { name: '바벨 장인', en: 'Barbell Technician', desc: 'Snatch·Clean 기술이 좋아요. 역도가 들어간 WOD에서 차이를 벌려요.' },
    GYMNASTICS: { name: '짐내스트', en: 'Gymnast', desc: 'Pull-up·Muscle-up·HSPU 같은 맨몸 기술이 강점이에요.' },
    PULL: { name: '바 스페셜리스트', en: 'Bar Specialist', desc: 'Pull-up·Muscle-up·T2B 같은 철봉 기술이 강점이에요.' },
    PUSH: { name: '핸드스탠드 마스터', en: 'Handstand Master', desc: 'HSPU·Handstand Walk 같은 미는 맨몸 기술이 강점이에요.' },
    SPRINT: { name: '스프린터', en: 'Sprinter', desc: '짧고 센 구간에 강해요. 500m Row·400m Run에서 앞서 나가요.' },
    ENDURANCE: { name: '디젤 엔진', en: 'Diesel Engine', desc: '오래 같은 속도로 가는 심폐 지구력이 무기예요. 긴 WOD에서 빛나요.' },
    HYROX: { name: '스테이션 킬러', en: 'Station Killer', desc: '슬레드·캐리 같은 하이록스 스테이션에 강해요.' }
  };
  return byTop[top.d];
}

// 저장 전후 능력 변화
export interface AbilityUp { id: number; rows: { d: Domain; from: number | null; to: number }[]; overall: [number | null, number | null]; bests?: { name: string; prev: number; now: number }[]; retest?: { name: string; one: number; est: number }[] }
export function abilityDelta(before: Analysis, after: Analysis, id: number): AbilityUp {
  const rows = after.domains.filter((x) => x.score !== null).map((x) => ({ d: x.d, from: before.domains.find((y) => y.d === x.d)?.score ?? null, to: x.score! })).filter((r) => r.from === null || r.to > r.from);
  return { id, rows, overall: [before.overall, after.overall] };
}
export const ABILITY_UP_KEY = 'zone5-ability-up';
