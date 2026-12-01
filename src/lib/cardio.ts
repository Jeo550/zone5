import type { Workout } from './db';
import { scoreOf } from './util';

// 유산소(MONOSTRUCTURAL): CARDIO 기록·유산소 하나만 있는 For Time 기록에서 페이스를 뽑는다.
// 섞인 와드 안의 유산소는 구간 시간을 모르니 거리(칼로리)만 쓴다.

export const CARDIO = 'Cardio';

// 종목(화면 칩) → 동작 키. 거리 기준과 칼로리 기준이 다른 동작인 종목이 있다
export interface Modality { id: string; label: string; dist?: string; cal?: string; per: number } // per: 페이스 기준 거리(m)
export const MODALITIES: Modality[] = [
  { id: 'run', label: 'RUN', dist: 'run', per: 1000 },
  { id: 'row', label: 'ROW', dist: 'row', cal: 'row-cal-', per: 500 },
  { id: 'ski', label: 'SKI', dist: 'skierg', cal: 'skierg-cal-', per: 500 },
  { id: 'bike', label: 'BIKEERG', dist: 'bike-erg', cal: 'bike-erg-cal-', per: 500 },
  { id: 'assault', label: 'ASSAULT', cal: 'assault-bike', per: 0 },
  { id: 'echo', label: 'ECHO', cal: 'echo-bike', per: 0 },
  { id: 'swim', label: 'SWIM', dist: 'swim', per: 100 }
];
const MOD_OF: Record<string, { m: Modality; cal: boolean }> = {};
for (const m of MODALITIES) { if (m.dist) MOD_OF[m.dist] = { m, cal: false }; if (m.cal) MOD_OF[m.cal] = { m, cal: true }; }
export const modOf = (key: string) => MOD_OF[key];
// 유산소 동작 (줄넘기·러킹 포함)
export const CARDIO_KEYS = new Set([...Object.keys(MOD_OF), 'single-under', 'double-under', 'triple-under', 'ruck']);
export const isCardioKey = (k: string) => CARDIO_KEYS.has(k);

// 한 번의 노력이 SPRINT인지: Run·Row·Ski 1km 이하, Bike 2km 이하, Swim 200m 이하, 30cal 이하, 시간 기준은 5분 이하
export function isSprint(key: string, amount: number, sec?: number): boolean {
  const mo = MOD_OF[key];
  if (key.endsWith('-under')) return true;
  if (key === 'ruck') return false;
  if (sec !== undefined && !amount) return sec <= 300;
  if (!mo) return true;
  if (mo.cal) return amount <= 30;
  const lim = mo.m.id === 'bike' ? 2000 : mo.m.id === 'swim' ? 200 : 1000;
  return amount <= lim;
}

export interface Effort { date: string; w: Workout; key: string; mod: Modality; cal: boolean; amount: number; sec: number; sprint: boolean; set?: number }

const repsOf = (a: string) => { const ns = a.match(/\d+(\.\d+)?/g); return ns ? ns.map(Number).reduce((x, y) => x + y, 0) : 0; };

// 기록 하나에서 나오는 유산소 노력들 (세트마다 하나)
export function effortsOf(w: Workout): Effort[] {
  const m = w.moves[0];
  if (!m || w.moves.length !== 1 || !w.result || (w.team || 1) > 1) return [];
  const mo = MOD_OF[m.key]; if (!mo) return [];
  const sets = w.sets || 1, out: Effort[] = [];
  const base = { date: w.date, w, key: m.key, mod: mo.m, cal: mo.cal };
  if (w.format === CARDIO && w.capMin) { // 시간 기준: 결과 = 총 거리(칼로리)
    const total = parseFloat(w.result); if (!total) return [];
    const sec = w.capMin * 60;
    return [{ ...base, amount: total / sets, sec, sprint: isSprint(m.key, 0, sec) }];
  }
  if (w.format !== CARDIO && w.format !== 'For Time') return [];
  if (w.capped) return [];
  const amt = w.format === CARDIO ? parseFloat(m.amount) : repsOf(m.amount) * sets;
  if (!amt) return [];
  if (w.format === CARDIO && w.splits && w.splits.length > 1) {
    w.splits.forEach((s, i) => { if (s.sec > 0) out.push({ ...base, amount: amt, sec: s.sec, sprint: isSprint(m.key, amt), set: i + 1 }); });
    return out;
  }
  const s = scoreOf('For Time', w.result); if (!s || s.v < 10 || s.v >= 1e6) return [];
  const per = w.format === CARDIO ? sets : 1;
  return [{ ...base, amount: amt, sec: s.v / per, sprint: isSprint(m.key, amt) }];
}

export function allEfforts(ws: Workout[]): Effort[] {
  return ws.flatMap(effortsOf).sort((a, b) => a.date.localeCompare(b.date));
}

// 페이스: 거리 → 기준 거리당 초, 칼로리 → 분당 칼로리
export function paceOf(e: Effort): number { return e.cal ? (e.amount / e.sec) * 60 : (e.sec / e.amount) * e.mod.per; }
export const mmss = (s: number) => { const r = Math.round(s); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; };
export function paceText(e: Effort): string { return e.cal ? `${(Math.round(paceOf(e) * 10) / 10).toFixed(1)} cal/min` : `${mmss(paceOf(e))} /${e.mod.per >= 1000 ? 'km' : e.mod.per + 'm'}`; }
export function amountText(e: { amount: number; cal: boolean }): string {
  if (e.cal) return `${Math.round(e.amount)}cal`;
  return e.amount >= 1000 && e.amount % 100 === 0 ? `${e.amount / 1000}km` : `${Math.round(e.amount)}m`;
}

// 상위권 기준(남자): 기준 거리를 걸리는 시간. 다른 거리는 Riegel 공식으로 늘리고 줄인다
const ELITE_REF: Record<string, [number, number]> = { run: [1000, 170], row: [500, 88], skierg: [500, 98], 'bike-erg': [1000, 105], swim: [100, 65] };
const ELITE_CAL: Record<string, [number, number]> = { 'row-cal-': [20, 42], 'skierg-cal-': [20, 48], 'bike-erg-cal-': [20, 40], 'assault-bike': [20, 36], 'echo-bike': [20, 34] };
const K = 1.07;
// 0~100+ 점수
export function effortScore(e: Effort, gender: 'm' | 'f'): number {
  const sx = gender === 'f' ? 1.12 : 1;
  if (e.cal) {
    const r = ELITE_CAL[e.key]; if (!r) return 0;
    const eliteSec = r[1] * Math.pow(e.amount / r[0], K) * sx;
    return (eliteSec / e.sec) * 100;
  }
  const r = ELITE_REF[e.key]; if (!r) return 0;
  const eliteSec = r[1] * Math.pow(e.amount / r[0], K) * sx;
  return (eliteSec / e.sec) * 100;
}

// 월별 총 거리(km) / 칼로리: 섞인 와드 속 유산소까지 전부
export function monthlyVolume(ws: Workout[], modId: string): { month: string; km: number; cal: number }[] {
  const by = new Map<string, { km: number; cal: number }>();
  for (const w of ws) {
    const rounds = w.format === 'AMRAP' ? Math.max(1, Number((w.result.match(/^\d+/) || ['1'])[0])) : (w.sets || 1);
    for (const m of w.moves) {
      const mo = MOD_OF[m.key]; if (!mo || mo.m.id !== modId) continue;
      let n: number;
      if (w.format === CARDIO && w.capMin) n = parseFloat(w.result) || 0;
      else n = (w.format === CARDIO ? parseFloat(m.amount) || 0 : repsOf(m.amount)) * rounds;
      const k = w.date.slice(0, 7), o = by.get(k) || { km: 0, cal: 0 };
      if (mo.cal) o.cal += n; else o.km += n / 1000;
      by.set(k, o);
    }
  }
  return [...by].map(([month, v]) => ({ month, ...v })).sort((a, b) => a.month.localeCompare(b.month));
}

// 와드 길이(초): 섞인 와드 속 유산소를 SPRINT/ENDURANCE로 나눌 때 씀
export function wodSeconds(w: Workout): number | null {
  if (w.format === 'AMRAP' && w.capMin) return w.capMin * 60;
  if (w.format === 'EMOM') return (w.sets || 1) * (w.every || 1) * 60;
  if (w.format === 'Tabata') return (w.sets && w.sets > 1 ? w.sets : 8) * 30;
  if (w.format === 'For Time') {
    if (w.capped && w.capMin) return w.capMin * 60;
    const s = scoreOf('For Time', w.result); if (s && s.v < 1e6) return s.v;
  }
  return w.durationMin ? w.durationMin * 60 : null;
}
