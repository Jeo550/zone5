import Dexie, { type Table } from 'dexie';
import { dropFalsePrs } from './util';

export type Sport = 'crossfit' | 'hyrox';
export type Kind = 'w' | 'r' | 'd' | 'c'; // 횟수+무게, 횟수만, 거리(m), 칼로리

export interface Profile {
  id?: number;
  name: string;
  box: string;
  gender: 'm' | 'f';
  weight?: number;
  birthYear?: number;
  title?: string; // 프로필에 단 수식어 id
  pinHash?: string;
  googleSub?: string; // 연결된 구글 계정 (PIN 찾기·드라이브 백업)
  googleEmail?: string;
  avatar?: string; // 프로필 사진 (작은 JPEG data URL)
  createdAt: number;
}

export interface Move {
  key: string;
  name: string;
  kind: Kind;
  amount: string;
  kg?: string;
}

export interface Workout {
  id?: number;
  profileId: number;
  date: string; // YYYY-MM-DD
  sport: Sport;
  format: string;
  name: string;
  result: string;
  sets?: number; // 크로스핏 세트(라운드) 수
  capMin?: number; // For Time 타임캡 / AMRAP 시간(분)
  every?: number; // EMOM 간격(분)
  capped?: boolean; // 타임캡에 걸림 → result는 한 개수
  team?: number; // 1=개인, 2=2인 팀
  rm?: number; // 근력: 1RM/3RM/5RM
  splits?: { label: string; sec: number }[]; // 하이록스 구간 기록
  durationMin?: number;
  rx: boolean;
  moves: Move[];
  tags: string[];
  good: string;
  bad: string;
  next: string;
  pr: boolean;
  best?: { name: string; lb: number }[]; // 이 기록에서 최고 무게를 갱신한 동작
  photos?: string[]; // 오늘의 사진 (JPEG data URL, 최대 3장, 첫 장이 대표 사진)
  createdAt: number;
}

// 미리 넣어 둔 WOD (아직 안 한 운동). 기록을 넣으면 Workout으로 옮기고 지운다
export type Plan = Pick<Workout, 'id' | 'profileId' | 'date' | 'sport' | 'format' | 'name' | 'sets' | 'capMin' | 'every' | 'team' | 'rm' | 'rx' | 'moves' | 'createdAt'>;

// 쓰다 만 기록. 다른 화면에 갔다 오거나 앱이 꺼져도 이어서 쓰게 이 폰에만 둔다 (백업에는 안 들어감)
export interface Draft { key: string; at: number; data: unknown }

class Zone5DB extends Dexie {
  profiles!: Table<Profile, number>;
  workouts!: Table<Workout, number>;
  plans!: Table<Plan, number>;
  drafts!: Table<Draft, string>;
  constructor() {
    super('zone5');
    this.version(1).stores({
      profiles: '++id, name',
      workouts: '++id, profileId, date, sport, name, [profileId+date]'
    });
    this.version(2).stores({ plans: '++id, profileId, date' });
    this.version(3).stores({ drafts: 'key' }).upgrade(async (tx) => {
      const t = tx.table<Workout, number>('workouts');
      for (const w of dropFalsePrs(await t.toArray())) await t.update(w.id!, { pr: false });
    });
  }
}

export const db = new Zone5DB();

// 마지막 구글 백업 뒤에 기록이 바뀌었는지 표시 (추가·수정·삭제 모두)
export const DIRTY_KEY = 'zone5-dirty', DIRTY_EVENT = 'zone5-dirty';
export function dirtyAt(): string | null { try { return localStorage.getItem(DIRTY_KEY); } catch { return null; } }
const markDirty = () => { try { localStorage.setItem(DIRTY_KEY, Date.now() + '-' + Math.random()); } catch { /* ignore */ } dispatchEvent(new Event(DIRTY_EVENT)); };
for (const t of [db.workouts, db.plans]) {
  t.hook('creating', () => { markDirty(); });
  t.hook('updating', () => { markDirty(); });
  t.hook('deleting', () => { markDirty(); });
}

export async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode('zone5:' + pin);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function exportBackup(): Promise<Blob> {
  const profiles = await db.profiles.toArray();
  const workouts = await db.workouts.toArray();
  const plans = await db.plans.toArray();
  const payload = { app: 'zone5', version: 1, exportedAt: new Date().toISOString(), profiles, workouts, plans };
  return new Blob([JSON.stringify(payload)], { type: 'application/json' });
}

export async function importBackup(text: string): Promise<{ profiles: number; workouts: number }> {
  const data = JSON.parse(text);
  if (data.app !== 'zone5' || !Array.isArray(data.profiles) || !Array.isArray(data.workouts)) {
    throw new Error('ZONE5 백업 파일이 아니에요.');
  }
  dropFalsePrs(data.workouts);
  await db.transaction('rw', db.profiles, db.workouts, db.plans, async () => {
    await db.workouts.clear();
    await db.plans.clear();
    await db.profiles.clear();
    await db.profiles.bulkAdd(data.profiles);
    await db.workouts.bulkAdd(data.workouts);
    if (Array.isArray(data.plans)) await db.plans.bulkAdd(data.plans);
  });
  await db.drafts.clear(); // 프로필 번호가 바뀌므로 쓰다 만 기록은 비운다
  return { profiles: data.profiles.length, workouts: data.workouts.length };
}

/** 백업을 지금 기록에 합친다. 이 폰의 기록은 지우지 않고, 없는 것만 더한다. 더한 기록 수를 돌려준다 */
export async function mergeBackup(text: string): Promise<number> {
  const data = JSON.parse(text) as { app: string; profiles: Profile[]; workouts: Workout[]; plans?: Plan[] };
  if (data.app !== 'zone5' || !Array.isArray(data.profiles) || !Array.isArray(data.workouts)) throw new Error('ZONE5 백업 파일이 아니에요.');
  dropFalsePrs(data.workouts);
  return db.transaction('rw', db.profiles, db.workouts, db.plans, async () => {
    const mine = await db.profiles.toArray();
    const ids = new Map<number, number>(); // 백업의 프로필 id → 이 폰의 프로필 id
    for (const p of data.profiles) {
      const same = mine.find((x) => x.createdAt === p.createdAt && x.name === p.name) || (p.googleSub ? mine.find((x) => x.googleSub === p.googleSub) : undefined);
      const { id, ...rest } = p;
      if (same) {
        ids.set(id!, same.id!);
        // 새 폰에서 비워 둔 칸만 백업 값으로 채운다
        const fill: Partial<Profile> = {};
        if (!same.box && p.box) fill.box = p.box;
        if (!same.weight && p.weight) fill.weight = p.weight;
        if (!same.birthYear && p.birthYear) fill.birthYear = p.birthYear;
        if (!same.avatar && p.avatar) fill.avatar = p.avatar;
        if (Object.keys(fill).length) await db.profiles.update(same.id!, fill);
      } else ids.set(id!, (await db.profiles.add(rest)) as number);
    }
    const tag = (x: { profileId: number; createdAt: number; date: string; name: string }) => [x.profileId, x.createdAt, x.date, x.name].join('|');
    const fresh = <T extends Workout | Plan>(from: T[], have: T[]) => {
      const seen = new Set(have.map(tag));
      return from.filter((x) => ids.has(x.profileId)).map((x) => { const { id: _i, ...r } = x; void _i; return { ...r, profileId: ids.get(x.profileId)! } as T; }).filter((x) => !seen.has(tag(x)));
    };
    const ws = fresh(data.workouts, await db.workouts.toArray());
    if (ws.length) await db.workouts.bulkAdd(ws);
    const ps = fresh(data.plans || [], await db.plans.toArray());
    if (ps.length) await db.plans.bulkAdd(ps);
    return ws.length;
  });
}
