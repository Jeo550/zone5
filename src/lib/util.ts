import type { Workout } from './db';
import { findMove, type Muscle } from './movements';
import { FEATURES } from './features';

export const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export function ymd(d: Date): string {
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s: string, n: number): string {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export function today(): string {
  return ymd(new Date());
}
export function labelDate(s: string): string {
  const d = parseYmd(s);
  return d.getMonth() + 1 + '월 ' + d.getDate() + '일 ' + DOW[d.getDay()] + '요일';
}
export function relDay(s: string): string {
  const t = today();
  if (s === t) return '오늘';
  if (s === addDays(t, -1)) return '어제';
  const d = parseYmd(s);
  const diff = (parseYmd(t).getTime() - d.getTime()) / 86400000;
  if (diff < 7) return DOW[d.getDay()];
  return d.getMonth() + 1 + '.' + d.getDate();
}

// 결과 문자열 → 비교용 숫자. higher=true면 클수록 좋음
export function scoreOf(format: string, result: string): { v: number; higher: boolean } | null {
  const r = result.trim();
  if (!r) return null;
  const cap = r.match(/^CAP\s*(\d+)/i);
  if (cap) return { v: 1e7 - Number(cap[1]), higher: false }; // 타임캡: 끝낸 기록보다 항상 느림
  if (format === 'AMRAP') {
    const m = r.match(/^(\d+)\s*(?:\+\s*(\d+))?$/);
    if (!m) return null;
    return { v: Number(m[1]) * 10000 + Number(m[2] || 0), higher: true };
  }
  if (format === 'EMOM' || format === 'Tabata') {
    const m = r.match(/^(\d+)/);
    return m ? { v: Number(m[1]), higher: true } : null;
  }
  if (format === '근력') {
    const m = r.match(/([\d.]+)/);
    return m ? { v: Number(m[1]), higher: true } : null;
  }
  if (format === 'Cardio') { // 시간 기준 유산소: 결과가 거리·칼로리 (많을수록 좋음)
    const m = r.match(/^([\d.]+)\s*(m|km|cal)$/i);
    if (m) return { v: Number(m[1]) * (m[2].toLowerCase() === 'km' ? 1000 : 1), higher: true };
  }
  // 시간: h:mm:ss, mm:ss, 또는 분 숫자
  const parts = r.split(':').map((x) => Number(x));
  if (parts.some((x) => Number.isNaN(x))) return null;
  const sec = parts.reduce((acc, x) => acc * 60 + x, 0) * (parts.length === 1 ? 60 : 1);
  return { v: sec, higher: false };
}

export function isBetter(format: string, a: string, b: string): boolean {
  const A = scoreOf(format, a), B = scoreOf(format, b);
  if (!A || !B) return false;
  return A.higher ? A.v > B.v : A.v < B.v;
}

// 이름 없이 저장한 와드는 이름이 형식("For Time")이라, 이름만 보면 서로 다른 와드가 같아 보인다
const noName = (w: Workout) => !w.name.trim() || w.name.trim().toLowerCase() === w.format.toLowerCase();
const movesKey = (w: Workout) => (w.moves || []).map((m) => [m.key, m.amount.trim(), (m.kg || '').trim()].join('|')).join('/');

export function sameWod(a: Workout, b: Workout): boolean {
  if (noName(a) || noName(b)) {
    // 이름이 없으면 동작·횟수·무게·시간까지 똑같아야 같은 와드
    if (!noName(a) || !noName(b) || !a.moves?.length || movesKey(a) !== movesKey(b)) return false;
    if ((a.format === 'AMRAP' && a.capMin !== b.capMin) || (a.format === 'EMOM' && (a.every || 1) !== (b.every || 1))) return false;
    return a.format === b.format && (a.sets || 1) === (b.sets || 1) && (a.team || 1) === (b.team || 1);
  }
  return a.format === b.format && (a.sets || 1) === (b.sets || 1) && (a.rm || 0) === (b.rm || 0) && (a.team || 1) === (b.team || 1) && a.name.trim().toLowerCase() === b.name.trim().toLowerCase();
}

// 기록을 견줘도 되는지: Rx와 Scaled는 따로 비교 (근력·유산소는 Rx 구분이 없음)
export function sameLevel(a: Workout, b: Workout): boolean {
  return a.format === '근력' || a.format === 'Cardio' || a.rx === b.rx;
}

// 예전 규칙으로 잘못 붙은 PR 떼기 (다른 와드와 비교했거나 Scaled로 Rx 기록을 이긴 경우). 떼어 낸 기록을 돌려준다
export function dropFalsePrs(ws: Workout[]): Workout[] {
  const off = ws.filter((w) => w.pr && w.sport === 'crossfit' && !ws.some((x) => x !== w && x.profileId === w.profileId && !!x.result && sameWod(x, w) && sameLevel(x, w) && isBetter(w.format, w.result, x.result)));
  off.forEach((w) => { w.pr = false; });
  return off;
}

function fmtSec(s: number): string {
  s = Math.round(Math.abs(s));
  return s >= 60 ? `${Math.floor(s / 60)}분 ${s % 60 ? (s % 60) + '초' : ''}`.trim() : `${s}초`;
}

// 지난 기록과 비교 문구. good: 좋아졌는지
export function compareText(format: string, now: string, prev: string): { text: string; good: boolean } | null {
  const A = scoreOf(format, now), B = scoreOf(format, prev);
  if (!A || !B || A.higher !== B.higher) return null;
  if (A.v === B.v) return { text: '지난번과 똑같아요', good: true };
  const good = A.higher ? A.v > B.v : A.v < B.v;
  if (!A.higher && A.v < 1e6 && B.v < 1e6) return { text: `지난번보다 ${fmtSec(A.v - B.v)} ${good ? '빨라요' : '느려요'}`, good };
  if (format === 'AMRAP') {
    const dr = Math.floor(A.v / 10000) - Math.floor(B.v / 10000), dp = (A.v % 10000) - (B.v % 10000);
    const parts = [dr ? `${Math.abs(dr)}라운드` : '', !dr && dp ? `${Math.abs(dp)}개` : ''].filter(Boolean).join(' ');
    return { text: `지난번보다 ${parts || '조금'} ${good ? '더 했어요' : '덜 했어요'}`, good };
  }
  if (A.higher) return { text: `지난번보다 ${Math.round(Math.abs(A.v - B.v) * 10) / 10}${format === '근력' ? 'lb' : ''} ${good ? '더' : '덜'}`, good };
  return { text: good ? '지난번보다 좋아졌어요' : '지난번보다 아쉬워요', good };
}

export function resultLabel(format: string): string {
  return format === 'AMRAP' ? '라운드 + 횟수' : format === 'EMOM' ? '완료 라운드' : format === 'Tabata' ? '가장 적게 한 라운드 개수' : format === '근력' ? '최고 무게 (lb)' : 'Time';
}
export function resultPlaceholder(format: string): string {
  return format === 'AMRAP' ? '예: 12+8' : format === 'EMOM' ? '예: 10' : format === 'Tabata' ? '예: 14' : format === '근력' ? '예: 225' : '예: 6:42';
}
export function displayResult(format: string, result: string): string {
  if (format === '근력' && /^[\d.]+$/.test(result.trim())) return result.trim() + 'lb';
  return result;
}

export function setsLabel(w: { sport: string; sets?: number }): string {
  return w.sport === 'crossfit' && w.sets && w.sets > 1 ? ` · ${w.sets} Sets` : '';
}

export function musclesOf(w: Workout): Muscle[] {
  const set: Muscle[] = [];
  for (const mv of w.moves) {
    const def = findMove(mv.key);
    def?.muscles.forEach((m) => { if (!set.includes(m)) set.push(m); });
  }
  return set;
}

const LEGS: Muscle[] = ['대퇴사두', '둔근', '햄스트링'];

export interface Feedback { tone: 'rest' | 'info'; title: string; body: string }

export function feedbackFor(ws: Workout[]): Feedback[] {
  const out: Feedback[] = [];
  const t = today();
  const dayHasLegs = (d: string) => ws.some((w) => w.date === d && musclesOf(w).some((m) => LEGS.includes(m)));
  let legStreak = 0;
  for (let i = 0; i < 7; i++) { if (dayHasLegs(addDays(t, -i))) legStreak++; else if (i > 0 || legStreak > 0) break; }
  if (legStreak >= 3) out.push({ tone: 'rest', title: `하체를 ${legStreak}일 연속 썼어요.`, body: '오늘은 쉬거나 상체·코어 위주로 가볍게 하세요.' });
  const trained = new Set(ws.map((w) => w.date));
  let consecutive = 0;
  for (let i = 0; i < 14; i++) { if (trained.has(addDays(t, -i))) consecutive++; else break; }
  if (consecutive >= 6 && legStreak < 3) out.push({ tone: 'rest', title: `${consecutive}일 연속 운동했어요.`, body: '하루 쉬면 다음 운동이 더 좋아져요.' });
  if (FEATURES.unusedMuscles && ws.length >= 5) {
    const groups: { name: string; muscles: Muscle[] }[] = [
      { name: '어깨', muscles: ['어깨'] }, { name: '등', muscles: ['광배', '승모근'] }, { name: '가슴', muscles: ['가슴'] },
      { name: '하체', muscles: LEGS }, { name: '코어', muscles: ['코어'] }
    ];
    for (const g of groups) {
      const last = ws.filter((w) => musclesOf(w).some((m) => g.muscles.includes(m))).map((w) => w.date).sort().pop();
      const days = last ? Math.round((parseYmd(t).getTime() - parseYmd(last).getTime()) / 86400000) : 99;
      if (days >= 10) { out.push({ tone: 'info', title: `${g.name}을(를) ${days >= 99 ? '한동안' : days + '일째'} 안 썼어요`, body: `${g.name}이 들어간 WOD를 넣어보세요.` }); break; }
    }
  }
  return out;
}

export function streak(ws: Workout[]): number {
  const days = new Set(ws.map((w) => w.date));
  let d = today();
  if (!days.has(d)) d = addDays(d, -1);
  let n = 0;
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

export function weekStart(s: string): string {
  const d = parseYmd(s);
  const back = (d.getDay() + 6) % 7; // 월요일 시작
  return addDays(s, -back);
}

export function fmtMinutes(min: number): string {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return h + ':' + String(m).padStart(2, '0');
}

// 동작 이름은 영어로 표시 (2026-12-01 Jay). 예전 기록에 한글 이름이 저장돼 있어도 key로 영어 이름을 찾아 씀
export function moveName(mv: { key?: string; name: string }): string { return (mv.key && findMove(mv.key)?.en) || mv.name; }

// 예전에 '데드리프트 1RM'처럼 한글 동작 이름으로 저장된 기록 이름도 영어로 보여 줌
// 화면 표시용 형식 이름 (저장 값 '근력'은 그대로 두고 보여 줄 때만 영어로)
export const fmtLabel = (f: string) => (f === '근력' ? 'Strength' : f);

// 피드백 칩: 저장 값은 한국어 그대로, 화면에선 영어 (영어 전환 2차 B안, 2026-12-13 Jay)
const TAG_EN: Record<string, string> = { '컨디션 좋음': 'Felt Good', '컨디션 별로': 'Felt Off', '페이스 조절 성공': 'Paced Well', '초반 오버페이스': 'Went Out Too Hot', '그립 털림': 'Grip Fried', '호흡 힘듦': 'Gassed', '스케일함': 'Scaled', '무릎·허리 불편': 'Knee / Back Pain' };
export const tagLabel = (t: string) => TAG_EN[t] || t;

export function wodName(w: { name: string; format?: string; moves?: { key: string; name?: string }[] }): string {
  // 이름 없이 저장된 와드(이름 = 형식)는 동작 이름으로 보여 줌: "For Time / CrossFit · For Time" 중복 방지
  const unnamed = !w.name.trim() || (!!w.format && w.name.trim().toLowerCase() === w.format.toLowerCase());
  if (unnamed && w.moves?.length) {
    const ns = w.moves.map((m) => findMove(m.key)?.en || m.name || '').filter(Boolean);
    if (ns.length) return ns.slice(0, 2).join(' + ') + (ns.length > 2 ? ` +${ns.length - 2}` : '');
  }
  let n = w.name || (w.format ? fmtLabel(w.format) : '');
  for (const m of w.moves || []) { const d = findMove(m.key); if (d && d.ko && n.includes(d.ko)) n = n.replace(d.ko, d.en); }
  return n;
}

export function moveText(mv: { key?: string; name: string; kind: string; amount: string; kg?: string }): string {
  const unit = mv.kind === 'd' ? 'm' : mv.kind === 'c' ? 'cal' : '';
  const amt = /^\d+$/.test(mv.amount) ? mv.amount + unit : mv.amount;
  return moveName(mv) + (mv.kg ? ' ' + mv.kg + 'lb' : '') + (amt ? ' · ' + amt : '');
}
