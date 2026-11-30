import type { Workout } from './db';
import { findMove } from './movements';
import { findBench } from './benchmarks';
import { scoreOf } from './util';
import { FEATURES } from './features';

// 운동 기록만으로 폰 안에서 계산하는 강점·약점 분석 (대략적인 지표)

export type Domain = '근력' | '역도' | '체조' | '엔진' | '근지구력' | '하이록스';
export const DOMAINS: Domain[] = (['근력', '역도', '체조', '엔진', '근지구력', '하이록스'] as Domain[]).filter((d) => FEATURES.hyrox || d !== '하이록스');
export const DOMAIN_DESC: Record<Domain, string> = {
  근력: 'Squat·Deadlift·Press 같은 최대 근력',
  역도: 'Snatch·Clean·Jerk 같은 바벨 기술과 파워',
  체조: 'Pull-up·HSPU·Muscle-up·T2B·Double Under 같은 맨몸 기술',
  엔진: 'Run·Row·Ski·Bike 같은 심폐 지구력',
  근지구력: 'Wall Ball·Burpee·KB Swing 같은 고반복 메트콘',
  하이록스: '슬레드·캐리·런지 등 하이록스 스테이션'
};

const DOMAIN_OF: Record<string, Domain> = {
  'back-squat': '근력', 'front-squat': '근력', 'overhead-squat': '근력', deadlift: '근력', 'strict-press': '근력', 'bench-press': '근력', 'push-press': '근력',
  snatch: '역도', 'power-snatch': '역도', clean: '역도', 'power-clean': '역도', 'clean-jerk': '역도', 'push-jerk': '역도',
  'pull-up': '체조', 'chest-to-bar': '체조', 'toes-to-bar': '체조', 'knees-to-elbow': '체조', 'handstand-push-up': '체조', 'handstand-walk': '체조', 'muscle-up': '체조', 'bar-muscle-up': '체조', 'ring-dip': '체조', 'rope-climb': '체조', pistol: '체조', 'double-under': '체조',
  run: '엔진', row: '엔진', skierg: '엔진', 'bike-erg': '엔진', 'assault-bike': '엔진', 'echo-bike': '엔진', 'single-under': '엔진',
  thruster: '근지구력', 'wall-ball': '근지구력', 'kettlebell-swing': '근지구력', 'dumbbell-snatch': '근지구력', burpee: '근지구력', 'bar-facing-burpee': '근지구력', 'box-jump': '근지구력', 'box-jump-over': '근지구력', 'walking-lunge': '근지구력', 'air-squat': '근지구력', 'sit-up': '근지구력', 'ghd-sit-up': '근지구력', 'push-up': '근지구력',
  'sled-push': '하이록스', 'sled-pull': '하이록스', 'farmers-carry': '하이록스', 'sandbag-carry': '하이록스', 'burpee-broad-jump': '하이록스', 'sandbag-lunge': '하이록스'
};

// 무게 기준(lb, 남/여): 이 무게를 들면 100점에 가까움
const ELITE_LB: Record<string, [number, number]> = {
  'back-squat': [405, 275], 'front-squat': [335, 225], 'overhead-squat': [275, 185], deadlift: [500, 335], 'strict-press': [185, 120], 'bench-press': [315, 185], 'push-press': [265, 175],
  snatch: [235, 160], 'power-snatch': [205, 140], clean: [300, 205], 'power-clean': [275, 185], 'clean-jerk': [300, 205], 'push-jerk': [285, 195],
  thruster: [225, 155], 'kettlebell-swing': [70, 53], 'dumbbell-snatch': [100, 70], 'sandbag-lunge': [100, 70], 'farmers-carry': [150, 100], 'sled-push': [400, 300], 'sled-pull': [300, 200]
};
// 한 번의 운동에서 소화한 개수 기준
const ELITE_REPS: Record<string, number> = {
  'pull-up': 100, 'chest-to-bar': 75, 'toes-to-bar': 75, 'knees-to-elbow': 75, 'handstand-push-up': 75, 'muscle-up': 30, 'bar-muscle-up': 30, 'ring-dip': 75, 'rope-climb': 15, pistol: 50, 'double-under': 300,
  'wall-ball': 150, burpee: 100, 'bar-facing-burpee': 75, 'box-jump': 100, 'box-jump-over': 75, 'walking-lunge': 100, 'air-squat': 300, 'sit-up': 150, 'ghd-sit-up': 75, 'push-up': 150, thruster: 75, 'kettlebell-swing': 100, 'dumbbell-snatch': 75
};
// 거리(m)·칼로리 기준
const ELITE_VOL: Record<string, number> = { run: 5000, row: 5000, skierg: 3000, 'bike-erg': 10000, 'assault-bike': 100, 'echo-bike': 100, 'single-under': 500, 'handstand-walk': 100, 'sandbag-carry': 400, 'farmers-carry': 400, 'burpee-broad-jump': 160, 'sled-push': 100, 'sled-pull': 100 };

// 벤치마크 기준 기록 [남, 여] (초 또는 AMRAP 라운드)와 영역
const BENCH_ELITE: Record<string, { d: Domain; v: [number, number] }> = {
  fran: { d: '근지구력', v: [150, 180] }, diane: { d: '근지구력', v: [150, 180] }, elizabeth: { d: '근지구력', v: [210, 240] }, karen: { d: '근지구력', v: [360, 420] },
  annie: { d: '체조', v: [420, 450] }, jackie: { d: '엔진', v: [360, 420] }, helen: { d: '엔진', v: [450, 510] }, nancy: { d: '엔진', v: [660, 720] }, kelly: { d: '엔진', v: [1200, 1320] },
  murph: { d: '엔진', v: [2100, 2400] }, dt: { d: '역도', v: [420, 480] }, grace: { d: '역도', v: [105, 120] }, isabel: { d: '역도', v: [105, 120] }, amanda: { d: '체조', v: [360, 420] },
  cindy: { d: '근지구력', v: [30, 28] }, mary: { d: '체조', v: [20, 17] }, chelsea: { d: '근지구력', v: [30, 30] }
};
const SHORT_BENCH = ['fran', 'grace', 'isabel', 'diane', 'elizabeth', 'karen', 'annie', 'amanda'];
const LONG_BENCH = ['murph', 'cindy', 'chelsea', 'helen', 'kelly', 'nancy', 'mary', 'dt'];

// 일반 와드 페이스: 상위권 선수가 동작 하나(개·m·cal)에 쓰는 대략적인 초 (남자 기준)
const ELITE_SEC: Record<string, number> = {
  'pull-up': 1.5, 'chest-to-bar': 1.9, 'toes-to-bar': 1.9, 'knees-to-elbow': 1.7, 'handstand-push-up': 2.5, 'muscle-up': 5, 'bar-muscle-up': 4, 'ring-dip': 2, 'rope-climb': 15, pistol: 2.5, 'double-under': 0.45, 'single-under': 0.35, 'handstand-walk': 1,
  'wall-ball': 2.3, burpee: 3.2, 'bar-facing-burpee': 3.8, 'box-jump': 2.2, 'box-jump-over': 3, 'walking-lunge': 1.5, 'air-squat': 1.1, 'sit-up': 1.3, 'ghd-sit-up': 2, 'push-up': 1.3,
  thruster: 2.4, 'kettlebell-swing': 1.8, 'dumbbell-snatch': 2.2,
  deadlift: 2, clean: 3, 'power-clean': 3, snatch: 3.5, 'power-snatch': 3, 'clean-jerk': 4.5, 'push-jerk': 2.5, 'push-press': 2.2, 'strict-press': 2.5, 'front-squat': 2.5, 'back-squat': 2.5, 'overhead-squat': 2.5, 'bench-press': 2,
  run: 0.21, row: 0.19, skierg: 0.21, 'bike-erg': 0.09
};
const ELITE_SEC_CAL: Record<string, number> = { row: 3, skierg: 3.5, 'bike-erg': 2.5, 'assault-bike': 2.5, 'echo-bike': 2.5 };

// 와드 하나를 상위권 페이스와 비교: 점수(0~100)와 영역별 시간 비중
export function wodPace(w: Workout, gender: 'm' | 'f'): { score: number; share: Partial<Record<Domain, number>> } | null {
  if (w.format !== 'For Time' && w.format !== 'AMRAP') return null;
  if (w.capped || (w.team || 1) > 1 || !w.result || !w.moves.length) return null;
  let roundSec = 0, roundUnits = 0; const byD: Partial<Record<Domain, number>> = {};
  for (const m of w.moves) {
    const d = DOMAIN_OF[m.key]; const per = m.kind === 'c' ? ELITE_SEC_CAL[m.key] : ELITE_SEC[m.key]; const n = repsOf(m.amount);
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
  const get = (key: string, name: string, domain: Domain) => { let a = acc.get(key); if (!a) { a = { domain, name, best: 0, lb: 0, vol: 0, count: 0, note: '' }; acc.set(key, a); } return a; };

  for (const w of ws) {
    const rounds = w.format === 'AMRAP' ? Math.max(1, Number((w.result.match(/^\d+/) || ['1'])[0])) : (w.sets || 1);
    for (const m of w.moves) {
      const domain = DOMAIN_OF[m.key]; if (!domain) continue;
      const a = get(m.key, findMove(m.key)?.en || m.name, domain); a.count++;
      const lb = maxLb(m.kg); if (lb > a.lb) a.lb = lb;
      const n = repsOf(m.amount) * rounds;
      if ((m.kind === 'd' || m.kind === 'c') && n > a.vol) a.vol = n;
      if ((m.kind === 'r' || m.kind === 'w') && n > a.vol) a.vol = n;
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
      const a = get(key, isRun ? '하이록스 러닝 (1km)' : sp.label, isRun ? '엔진' : '하이록스');
      a.count++;
      // 엘리트 기준: 남 1:05:00, 여 1:12:00 완주의 구간 비율
      const eliteTotal = g ? 4320 : 3900;
      const share = isRun ? 6.2 : ({ 'SkiErg 1000m': 5.6, 'Sled Push 50m': 4.6, 'Sled Pull 50m': 5.9, 'Burpee Broad Jump 80m': 6.8, 'Row 1000m': 5.8, 'Farmers Carry 200m': 2.6, 'Sandbag Lunges 100m': 5.4, 'Wall Balls 100': 6.3 } as Record<string, number>)[sp.label] || 6;
      const sc = ((eliteTotal * share) / 100 / sp.sec) * 100;
      if (sc > a.best) { a.best = sc; a.note = hrs(sp.sec); }
    }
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
  if (sc('체조') >= 0 && sc('근력') >= 0) tags.push(sc('체조') > sc('근력') + 15 ? '맨몸 강자' : sc('근력') > sc('체조') + 15 ? '바벨 선호' : '');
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
  if (two('근력', '엔진')) return { name: '하이브리드 애슬릿', en: 'Hybrid Athlete', desc: '무게도 들고 오래 달리기도 하는 타입. ' + (FEATURES.hyrox ? '하이록스에 특히 잘 맞아요.' : '고중량 섞인 긴 WOD에 강해요.') };
  if (two('근력', '역도')) return { name: '바벨 몬스터', en: 'Barbell Monster', desc: '바벨만 보면 신나는 타입. 무거운 WOD에서 순위를 끌어올려요.' };
  if (two('체조', '근지구력')) return { name: '맨몸 스페셜리스트', en: 'Bodyweight Specialist', desc: '가벼운 몸으로 빠르게 반복하는 데 강해요. 체조가 많은 WOD가 기회.' };
  if (two('엔진', '근지구력')) return { name: '메트콘 머신', en: 'Metcon Machine', desc: '숨이 턱까지 차도 멈추지 않는 타입. 긴 메트콘에서 빛나요.' };
  if (two('엔진', '하이록스')) return { name: '하이록스 레이서', en: 'HYROX Racer', desc: '달리고 밀고 끄는 데 최적화된 몸. 대회 페이스 관리가 무기예요.' };
  if (shortB !== null && longB !== null && shortB - longB > 15) return { name: '스프린터', en: 'Sprinter', desc: '짧고 강한 WOD(Fran·Grace)에 강해요. 긴 WOD에선 페이스 조절이 숙제.' };
  if (shortB !== null && longB !== null && longB - shortB > 15) return { name: '디젤', en: 'Diesel', desc: '시작은 조용하지만 끝까지 같은 속도로 가는 타입. Murph 같은 긴 WOD에 강해요.' };
  const byTop: Record<Domain, AthleteType> = {
    근력: sc('엔진') >= 0 && sc('엔진') < 40 ? { name: '그라인더', en: 'Grinder', desc: '힘은 넘치지만 심폐가 숙제. 무거운 WOD를 묵묵히 갈아내는 타입.' } : { name: '파워리프터형', en: 'Powerlifter', desc: '스쿼트·데드 같은 최대 근력이 무기예요.' },
    역도: { name: '바벨 장인', en: 'Barbell Technician', desc: 'Snatch·Clean 기술이 좋아요. 역도가 들어간 WOD에서 차이를 벌려요.' },
    체조: { name: '짐내스트', en: 'Gymnast', desc: 'Pull-up·Muscle-up·HSPU 같은 체조 기술이 강점이에요.' },
    엔진: { name: '엔진형', en: 'Engine', desc: '심폐 지구력이 무기. Run·Row가 들어가면 앞서 나가요.' },
    근지구력: { name: '메트콘 머신', en: 'Metcon Machine', desc: 'Wall Ball·Burpee 같은 고반복을 쉬지 않고 이어 가는 타입.' },
    하이록스: { name: '스테이션 킬러', en: 'Station Killer', desc: '슬레드·캐리 같은 하이록스 스테이션에 강해요.' }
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
