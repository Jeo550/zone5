import type { Profile, Workout } from './db';
import { SPORTS, TITLES, earnedTitles, missionRecord, type Cat, type SportId, type Tier } from './titles';

// 종목별 경험치(XP)와 레벨. 숫자로만 표시한다.
export const XP = { workout: 10, pr: 20, week: 30, weekFull: 50, month: 100, season: 300 };
export const TIER_XP: Record<Tier, number> = { b: 20, s: 50, g: 100, p: 200, l: 500 };
const CAT_SPORT: Partial<Record<Cat, SportId>> = { 벤치마크: 'crossfit', 근력: 'crossfit', 역도: 'crossfit', 체조: 'crossfit', 하이록스: 'hyrox' };
export const MAX_LEVEL = 99;

// 레벨 L → L+1에 필요한 XP: 50 + 25×L (레벨 2까지 75, 30레벨까지 누적 약 1.2만)
export const stepXp = (l: number) => 50 + 25 * l;
export function levelOf(xp: number): { level: number; cur: number; need: number } {
  let l = 1, left = xp;
  while (l < MAX_LEVEL && left >= stepXp(l)) { left -= stepXp(l); l++; }
  return { level: l, cur: left, need: l >= MAX_LEVEL ? 0 : stepXp(l) };
}

export interface SportXp { id: SportId | 'all'; ko: string; short: string; xp: number; level: number; cur: number; need: number; parts: { label: string; xp: number }[] }

export function levels(ws: Workout[], p: Profile): { sports: SportXp[]; total: SportXp } {
  const { earned } = earnedTitles(ws, p);
  const titleXp: Record<string, number> = { crossfit: 0, hyrox: 0, common: 0 };
  for (const t of TITLES) if (earned.has(t.id)) titleXp[CAT_SPORT[t.cat] || 'common'] += TIER_XP[t.tier];
  const sports: SportXp[] = SPORTS.map((s) => {
    const mine = ws.filter((w) => w.sport === s.id), m = missionRecord(ws, s.id);
    const parts = [
      { label: `운동 기록 ${mine.length}회`, xp: mine.length * XP.workout },
      { label: `PR ${mine.filter((w) => w.pr).length}번`, xp: mine.filter((w) => w.pr).length * XP.pr },
      { label: `주간 미션 ${m.week.done}개`, xp: m.week.done * XP.week + m.week.full * XP.weekFull },
      { label: `월간 미션 ${m.month.done}개`, xp: m.month.done * XP.month },
      { label: `시즌 미션 ${m.season.done}개`, xp: m.season.done * XP.season },
      { label: '수식어', xp: titleXp[s.id] }
    ];
    const xp = parts.reduce((a, b) => a + b.xp, 0);
    return { id: s.id, ko: s.ko, short: s.short, xp, ...levelOf(xp), parts };
  });
  const all = sports.reduce((a, b) => a + b.xp, 0) + titleXp.common;
  const total: SportXp = { id: 'all', ko: '선수', short: '선수', xp: all, ...levelOf(all), parts: [...sports.map((s) => ({ label: s.ko, xp: s.xp })), { label: '공통 수식어', xp: titleXp.common }] };
  return { sports, total };
}

// 레벨업 축하용: 마지막으로 본 레벨
const SEEN = (pid: number) => 'zone5-level-seen-' + pid;
export function seenLevels(pid: number): Record<string, number> | null { try { const v = localStorage.getItem(SEEN(pid)); return v ? JSON.parse(v) : null; } catch { return null; } }
export function saveSeenLevels(pid: number, v: Record<string, number>) { try { localStorage.setItem(SEEN(pid), JSON.stringify(v)); } catch { /* ignore */ } }
