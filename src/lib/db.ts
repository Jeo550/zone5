import Dexie, { type Table } from 'dexie';
import type { HealthData } from './health';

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
  maxHr?: number; // 최대 심박 직접 입력 (없으면 나이로 계산)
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
  health?: HealthData; // 워치 심박·칼로리 (헬스 커넥트)
  healthOff?: boolean; // 사용자가 워치 기록을 뗌 → 자동으로 다시 붙이지 않음
  createdAt: number;
}

// 미리 넣어 둔 WOD (아직 안 한 운동). 기록을 넣으면 Workout으로 옮기고 지운다
export type Plan = Pick<Workout, 'id' | 'profileId' | 'date' | 'sport' | 'format' | 'name' | 'sets' | 'capMin' | 'every' | 'team' | 'rm' | 'rx' | 'moves' | 'createdAt'>;

class Zone5DB extends Dexie {
  profiles!: Table<Profile, number>;
  workouts!: Table<Workout, number>;
  plans!: Table<Plan, number>;
  constructor() {
    super('zone5');
    this.version(1).stores({
      profiles: '++id, name',
      workouts: '++id, profileId, date, sport, name, [profileId+date]'
    });
    this.version(2).stores({ plans: '++id, profileId, date' });
  }
}

export const db = new Zone5DB();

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
  await db.transaction('rw', db.profiles, db.workouts, db.plans, async () => {
    await db.workouts.clear();
    await db.plans.clear();
    await db.profiles.clear();
    await db.profiles.bulkAdd(data.profiles);
    await db.workouts.bulkAdd(data.workouts);
    if (Array.isArray(data.plans)) await db.plans.bulkAdd(data.plans);
  });
  return { profiles: data.profiles.length, workouts: data.workouts.length };
}
