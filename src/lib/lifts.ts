import type { Workout } from './db';
import { findMove } from './movements';

// 무게 기록 공용: 1RM, 와드에서 든 무게, 최고 무게 갱신, 1RM 다시 재기 권유

export const epley = (v: number, r: number) => (r > 1 ? v * (1 + r / 30) : v);

export interface Lift { key: string; name: string; recs: { w: Workout; date: string; rm: number; v: number }[] }

export const numOf = (s: string) => { const m = s.match(/[\d.]+/); return m ? Number(m[0]) : 0; };

export function groupLifts(ws: Workout[]): Map<string, Lift> {
  const map = new Map<string, Lift>();
  for (const w of ws) {
    if (w.sport !== 'crossfit' || w.format !== '근력' || !w.result) continue;
    const v = numOf(w.result); if (!v) continue;
    const mk = w.moves[0]?.key;
    const key = mk && findMove(mk) ? mk : 'n:' + w.name.replace(/\s*\d+RM$/i, '').trim().toLowerCase();
    const name = (mk && findMove(mk)?.en) || w.moves[0]?.name || w.name.replace(/\s*\d+RM$/i, '').trim();
    if (!map.has(key)) map.set(key, { key, name, recs: [] });
    map.get(key)!.recs.push({ w, date: w.date, rm: w.rm || 0, v });
  }
  for (const l of map.values()) l.recs.sort((a, b) => (a.date + a.w.createdAt).localeCompare(b.date + b.w.createdAt));
  return map;
}

// 대표 1RM: 실제 1RM 최고, 없으면 3RM·5RM으로 추정
export function bestOne(l?: Lift): { v: number; est: boolean } | null {
  if (!l) return null;
  const one = l.recs.filter((r) => r.rm === 1);
  if (one.length) return { v: Math.max(...one.map((r) => r.v)), est: false };
  const est = l.recs.filter((r) => r.rm > 1);
  if (est.length) return { v: Math.round(Math.max(...est.map((r) => epley(r.v, r.rm)))), est: true };
  return null;
}


const maxLb = (s?: string) => { const ns = (s || '').match(/\d+(\.\d+)?/g); return ns ? Math.max(...ns.map(Number)) : 0; };
// 한 세트 반복 수: "21-15-9" → 9, "5x5" → 5, "3" → 3 (최대 10까지만 추정에 씀)
const setReps = (amount: string) => { const ns = (amount.match(/\d+/g) || []).map(Number).filter((n) => n > 0); return ns.length ? Math.min(10, Math.min(...ns)) : 1; };
export const isLoadMove = (key: string) => findMove(key)?.kind === 'w';

// 이 기록에서 동작별로 든 가장 무거운 무게(lb). 근력 기록은 결과 무게도 포함
export function loadsOf(w: Workout): Map<string, { name: string; lb: number; reps: number }> {
  const out = new Map<string, { name: string; lb: number; reps: number }>();
  const put = (key: string, name: string, lb: number, reps: number) => { const o = out.get(key); if (lb > 0 && (!o || lb > o.lb)) out.set(key, { name, lb, reps }); };
  for (const m of w.moves) if (isLoadMove(m.key)) put(m.key, findMove(m.key)?.en || m.name, maxLb(m.kg), setReps(m.amount));
  if (w.format === '근력' && w.result && w.moves[0] && isLoadMove(w.moves[0].key)) put(w.moves[0].key, findMove(w.moves[0].key)?.en || w.moves[0].name, numOf(w.result), w.rm || 1);
  return out;
}

// 성장 그래프: 와드(근력 기록 제외)에서 그날 든 가장 무거운 무게
export function wodLoadSeries(ws: Workout[], key: string): { date: string; v: number }[] {
  const by = new Map<string, number>();
  for (const w of ws) { if (w.format === '근력') continue; const m = w.moves.filter((x) => x.key === key).map((x) => maxLb(x.kg)); const v = m.length ? Math.max(...m) : 0; if (v > 0 && v > (by.get(w.date) || 0)) by.set(w.date, v); }
  return [...by].map(([date, v]) => ({ date, v })).sort((a, b) => a.date.localeCompare(b.date));
}

export interface NewBest { key: string; name: string; prev: number; now: number }
export interface Retest { key: string; name: string; one: number; est: number }

// 저장하는 와드 w에서 예전 와드보다 무거운 무게를 들었는지 (처음 하는 동작은 제외)
// 와드끼리 비교 (1RM 같은 근력 기록은 따로 PR로 표시돼서 제외)
export function newBests(ws: Workout[], w: Workout): NewBest[] {
  if (w.format === '근력') return [];
  const others = ws.filter((x) => x.id !== w.id && x.date <= w.date && x.format !== '근력');
  const out: NewBest[] = [];
  for (const [key, l] of loadsOf(w)) {
    const prev = Math.max(0, ...others.map((x) => loadsOf(x).get(key)?.lb || 0));
    if (prev > 0 && l.lb > prev) out.push({ key, name: l.name, prev, now: l.lb });
  }
  return out;
}

// 든 무게·반복으로 추정한 1RM이 기록된 1RM보다 크면 다시 재보기 권유
export function retests(ws: Workout[], w: Workout): Retest[] {
  const lifts = groupLifts(ws.filter((x) => x.id !== w.id));
  const out: Retest[] = [];
  for (const [key, l] of loadsOf(w)) {
    if (w.format === '근력' && (w.rm || 0) === 1) continue;
    const one = lifts.get(key)?.recs.filter((r) => r.rm === 1).map((r) => r.v) || [];
    if (!one.length) continue;
    const best = Math.max(...one), est = Math.round(epley(l.lb, l.reps));
    if (est > best) out.push({ key, name: l.name, one: best, est });
  }
  return out;
}
