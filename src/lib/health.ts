import { Capacitor } from '@capacitor/core';
import type { HealthDataType, Workout as HcWorkout } from '@capgo/capacitor-health';
import { db, type Profile, type Workout } from './db';

// 헬스 커넥트(안드로이드) 연동. 삼성 헬스·가민 커넥트 등이 헬스 커넥트에 넣은 운동·심박·칼로리를
// 폰 안에서 읽기만 한다. 서버로 보내지 않는다. 플레이 스토어 앱(Capacitor)에서만 동작하고 웹에선 꺼져 있다.

/** 와드 기록에 붙는 워치 데이터 (Workout.health) */
export interface HealthData {
  id?: string; // 헬스 커넥트 운동 id
  src: string; // 앱 이름 (Samsung Health, Garmin Connect …)
  dev?: string; // 기기 이름 (헬스 커넥트가 알려 줄 때만)
  start: string; // 워치 운동 시작·끝 (ISO)
  end: string;
  avg?: number; // 평균 심박
  max?: number; // 최대 심박
  kcal?: number;
  zones?: number[]; // 존1~5에 있었던 초
  maxHr: number; // 존 계산에 쓴 최대 심박
  curve?: number[]; // 그래프용 심박 (최대 80개)
}

const READ: HealthDataType[] = ['workouts', 'heartRate', 'calories', 'totalCalories'];
const CONNECTED_KEY = 'zone5-hc-connected';
const AUTO_KEY = 'zone5-hc-auto';

export const healthSupported = () => Capacitor.getPlatform() === 'android';
export const healthConnected = () => { try { return localStorage.getItem(CONNECTED_KEY) === '1'; } catch { return false; } };
export const healthAuto = () => { try { return localStorage.getItem(AUTO_KEY) !== '0'; } catch { return true; } };
export const setHealthAuto = (on: boolean) => { try { localStorage.setItem(AUTO_KEY, on ? '1' : '0'); } catch { /* ignore */ } };

async function plugin() { return (await import('@capgo/capacitor-health')).Health; }

export async function healthAvailable(): Promise<{ ok: boolean; reason?: string }> {
  if (!healthSupported()) return { ok: false, reason: '플레이 스토어 앱에서만 쓸 수 있어요' };
  try { const r = await (await plugin()).isAvailable(); return { ok: r.available, reason: r.available ? undefined : '헬스 커넥트가 없어요. 플레이 스토어에서 설치해 주세요' }; }
  catch { return { ok: false, reason: '헬스 커넥트를 확인하지 못했어요' }; }
}

/** 권한 창을 띄운다. 운동과 심박을 허락해야 연결된 걸로 본다 */
export async function connectHealth(): Promise<boolean> {
  const H = await plugin();
  const r = await H.requestAuthorization({ read: READ });
  const ok = r.readAuthorized.includes('workouts') && r.readAuthorized.includes('heartRate');
  try { localStorage.setItem(CONNECTED_KEY, ok ? '1' : '0'); } catch { /* ignore */ }
  return ok;
}

/** 앱을 다시 열었을 때 권한이 아직 살아 있는지 (헬스 커넥트 설정에서 끌 수 있음) */
export async function refreshHealthStatus(): Promise<boolean> {
  if (!healthSupported()) return false;
  try {
    const r = await (await plugin()).checkAuthorization({ read: READ });
    const ok = r.readAuthorized.includes('workouts') && r.readAuthorized.includes('heartRate');
    try { localStorage.setItem(CONNECTED_KEY, ok ? '1' : '0'); } catch { /* ignore */ }
    return ok;
  } catch { return healthConnected(); }
}

export async function openHealthSettings() { try { await (await plugin()).openHealthConnectSettings(); } catch { /* ignore */ } }
export async function disconnectHealth() { try { localStorage.setItem(CONNECTED_KEY, '0'); } catch { /* ignore */ } }

const APPS: Record<string, string> = {
  'com.sec.android.app.shealth': 'Samsung Health',
  'com.garmin.android.apps.connectmobile': 'Garmin Connect',
  'com.google.android.apps.fitness': 'Google Fit',
  'com.strava': 'Strava',
  'com.fitbit.FitbitMobile': 'Fitbit',
  'com.google.android.apps.healthdata': 'Health Connect',
  'com.coros.coros': 'COROS',
  'com.huami.watch.hmwatchmanager': 'Zepp',
  'com.polar.polarflow': 'Polar Flow',
  'com.suunto.android': 'Suunto',
  'com.whoop.android': 'WHOOP'
};
export const appName = (s?: string) => (s ? APPS[s] || s : '워치');

/** 나이로 계산한 최대 심박 (프로필에서 직접 고칠 수 있음) */
export function maxHrOf(p: Pick<Profile, 'birthYear' | 'maxHr'>): number {
  if (p.maxHr && p.maxHr > 120 && p.maxHr < 240) return p.maxHr;
  if (p.birthYear) return Math.round(220 - (new Date().getFullYear() - p.birthYear));
  return 190;
}
/** 심박 → 존 (1~5, 최대 심박의 50% 아래면 0) */
export const zoneOf = (bpm: number, maxHr: number) => { const r = bpm / maxHr; return r >= 0.9 ? 5 : r >= 0.8 ? 4 : r >= 0.7 ? 3 : r >= 0.6 ? 2 : r >= 0.5 ? 1 : 0; };

/** 심박 샘플(시간순) → 통계. 샘플 사이 간격은 최대 30초까지만 그 심박으로 친다 */
export function hrStats(samples: { t: number; bpm: number }[], maxHr: number, endMs: number) {
  if (!samples.length) return {};
  const zones = [0, 0, 0, 0, 0];
  let sum = 0, wsum = 0, max = 0;
  samples.forEach((s, i) => {
    const next = i + 1 < samples.length ? samples[i + 1].t : endMs;
    const dt = Math.max(1, Math.min(30, (next - s.t) / 1000));
    sum += s.bpm * dt; wsum += dt; max = Math.max(max, s.bpm);
    const z = zoneOf(s.bpm, maxHr); if (z) zones[z - 1] += dt;
  });
  // 그래프용: 최대 80개로 줄임 (구간 평균)
  const N = 80, curve: number[] = [];
  if (samples.length <= N) samples.forEach((s) => curve.push(s.bpm));
  else for (let i = 0; i < N; i++) {
    const a = Math.floor(i * samples.length / N), b = Math.max(a + 1, Math.floor((i + 1) * samples.length / N));
    let t = 0; for (let j = a; j < b; j++) t += samples[j].bpm; curve.push(Math.round(t / (b - a)));
  }
  return { avg: Math.round(sum / wsum), max: Math.round(max), zones: zones.map(Math.round), curve };
}

export interface Session { id?: string; src: string; dev?: string; start: string; end: string; min: number; kcal?: number; type: string }

const dayRange = (date: string) => { const s = new Date(date + 'T00:00:00'); const e = new Date(s); e.setDate(e.getDate() + 1); return { s, e }; };

/** 그날 헬스 커넥트에 들어온 운동 (2분 넘는 것만, 시간순) */
export async function sessionsOn(date: string): Promise<Session[]> {
  const H = await plugin();
  const { s, e } = dayRange(date);
  const r = await H.queryWorkouts({ startDate: s.toISOString(), endDate: e.toISOString(), limit: 50, ascending: true });
  return r.workouts
    .filter((x: HcWorkout) => x.duration >= 120)
    .map((x: HcWorkout) => ({ id: x.platformId, src: appName(x.sourceId || x.sourceName), dev: x.sourceName && x.sourceName !== x.sourceId ? x.sourceName : undefined, start: x.startDate, end: x.endDate, min: Math.round(x.duration / 60), kcal: x.totalEnergyBurned ? Math.round(x.totalEnergyBurned) : undefined, type: x.workoutType }));
}

/** 와드에 맞는 운동 고르기: 기록을 저장한 시각(createdAt)이 그날이면 그 전에 끝난 것 중 가장 가까운 것, 아니면 가장 긴 것 */
export function pickSession(list: Session[], w: Pick<Workout, 'date' | 'createdAt'>): Session | undefined {
  if (!list.length) return undefined;
  const { s, e } = dayRange(w.date);
  const at = w.createdAt;
  if (at >= s.getTime() && at < e.getTime() + 6 * 3600e3) {
    const before = list.filter((x) => new Date(x.start).getTime() <= at);
    if (before.length) return before.reduce((a, b) => (Math.abs(at - new Date(b.end).getTime()) < Math.abs(at - new Date(a.end).getTime()) ? b : a));
  }
  return list.reduce((a, b) => (b.min > a.min ? b : a));
}

/** 고른 운동의 심박을 읽어 HealthData로 */
export async function readSession(x: Session, maxHr: number): Promise<HealthData> {
  const H = await plugin();
  const r = await H.readSamples({ dataType: 'heartRate', startDate: x.start, endDate: x.end, limit: 10000, ascending: true });
  const s0 = new Date(x.start).getTime(), e0 = new Date(x.end).getTime();
  const samples = r.samples
    .map((s) => ({ t: new Date(s.startDate).getTime(), bpm: s.value }))
    .filter((s) => s.t >= s0 && s.t <= e0 && s.bpm > 30 && s.bpm < 240)
    .sort((a, b) => a.t - b.t);
  return { id: x.id, src: x.src, dev: x.dev, start: x.start, end: x.end, kcal: x.kcal, maxHr, ...hrStats(samples, maxHr, e0) };
}

/** 기록 요약을 열 때: 연결돼 있고 자동 붙이기가 켜져 있고 아직 안 붙었으면 찾아서 붙인다 */
export async function autoAttach(w: Workout, p: Profile): Promise<HealthData | null> {
  if (!healthSupported() || !healthConnected() || !healthAuto() || w.health || w.healthOff || !w.id) return null;
  const list = await sessionsOn(w.date);
  const x = pickSession(list, w);
  if (!x) return null;
  const h = await readSession(x, maxHrOf(p));
  await db.workouts.update(w.id, { health: h });
  return h;
}

export const mmss = (sec: number) => { sec = Math.round(sec); return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0'); };
export const clock = (iso: string) => new Date(iso).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false });

// 공유카드에 넣을 심박 항목
export type HrItem = 'avg' | 'max' | 'z5' | 'kcal';
export const HR_ITEMS: { k: HrItem; label: string }[] = [{ k: 'avg', label: 'AVG' }, { k: 'max', label: 'MAX' }, { k: 'z5', label: 'ZONE 5' }, { k: 'kcal', label: 'KCAL' }];
export function hrStatList(h: HealthData, items: HrItem[]): { l: string; v: string; u?: string }[] {
  const out: { l: string; v: string; u?: string }[] = [];
  for (const k of items) {
    if (k === 'avg' && h.avg) out.push({ l: 'AVG HR', v: String(h.avg), u: 'bpm' });
    if (k === 'max' && h.max) out.push({ l: 'MAX HR', v: String(h.max), u: 'bpm' });
    if (k === 'z5' && h.zones && h.zones[4] > 0) out.push({ l: 'ZONE 5', v: mmss(h.zones[4]) });
    if (k === 'kcal' && h.kcal) out.push({ l: 'CALORIES', v: String(h.kcal), u: 'kcal' });
  }
  return out;
}
/** 템플릿 카드에 한 줄로: "AVG 158 BPM · MAX 184 BPM · ZONE 5 2:48" */
export const hrLine = (h: HealthData, items: HrItem[]) => hrStatList(h, items).map((s) => (s.u === 'kcal' ? `${s.v} KCAL` : [s.l === 'AVG HR' ? 'AVG' : s.l === 'MAX HR' ? 'MAX' : s.l, s.v, s.u === 'bpm' ? 'BPM' : ''].filter(Boolean).join(' '))).join(' · ');
