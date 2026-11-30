import type { Move } from './db';
import { findMove } from './movements';

// 널리 알려진 크로스핏 벤치마크 WOD (무게는 lb, [남, 여])
export interface Bench {
  name: string;
  kind: 'Girl' | 'Hero';
  format: 'For Time' | 'AMRAP' | 'EMOM';
  sets?: number;
  minutes?: number;
  desc: string;
  moves: { key: string; amount: string; lb?: [number, number] }[];
}

export const BENCHMARKS: Bench[] = [
  { name: 'Fran', kind: 'Girl', format: 'For Time', desc: '21-15-9 Thruster, Pull-up', moves: [{ key: 'thruster', amount: '21-15-9', lb: [95, 65] }, { key: 'pull-up', amount: '21-15-9' }] },
  { name: 'Grace', kind: 'Girl', format: 'For Time', desc: 'Clean & Jerk 30회', moves: [{ key: 'clean-jerk', amount: '30', lb: [135, 95] }] },
  { name: 'Isabel', kind: 'Girl', format: 'For Time', desc: 'Snatch 30회', moves: [{ key: 'snatch', amount: '30', lb: [135, 95] }] },
  { name: 'Diane', kind: 'Girl', format: 'For Time', desc: '21-15-9 Deadlift, HSPU', moves: [{ key: 'deadlift', amount: '21-15-9', lb: [225, 155] }, { key: 'handstand-push-up', amount: '21-15-9' }] },
  { name: 'Elizabeth', kind: 'Girl', format: 'For Time', desc: '21-15-9 Clean, Ring Dip', moves: [{ key: 'clean', amount: '21-15-9', lb: [135, 95] }, { key: 'ring-dip', amount: '21-15-9' }] },
  { name: 'Helen', kind: 'Girl', format: 'For Time', sets: 3, desc: '3라운드: 400m Run, KB Swing 21, Pull-up 12', moves: [{ key: 'run', amount: '400' }, { key: 'kettlebell-swing', amount: '21', lb: [53, 35] }, { key: 'pull-up', amount: '12' }] },
  { name: 'Karen', kind: 'Girl', format: 'For Time', desc: 'Wall Ball 150회', moves: [{ key: 'wall-ball', amount: '150', lb: [20, 14] }] },
  { name: 'Annie', kind: 'Girl', format: 'For Time', desc: '50-40-30-20-10 Double Under, Sit-up', moves: [{ key: 'double-under', amount: '50-40-30-20-10' }, { key: 'sit-up', amount: '50-40-30-20-10' }] },
  { name: 'Jackie', kind: 'Girl', format: 'For Time', desc: '1000m Row, Thruster 50, Pull-up 30', moves: [{ key: 'row', amount: '1000' }, { key: 'thruster', amount: '50', lb: [45, 35] }, { key: 'pull-up', amount: '30' }] },
  { name: 'Nancy', kind: 'Girl', format: 'For Time', sets: 5, desc: '5라운드: 400m Run, OHS 15', moves: [{ key: 'run', amount: '400' }, { key: 'overhead-squat', amount: '15', lb: [95, 65] }] },
  { name: 'Kelly', kind: 'Girl', format: 'For Time', sets: 5, desc: '5라운드: 400m Run, Box Jump 30, Wall Ball 30', moves: [{ key: 'run', amount: '400' }, { key: 'box-jump', amount: '30' }, { key: 'wall-ball', amount: '30', lb: [20, 14] }] },
  { name: 'Amanda', kind: 'Girl', format: 'For Time', desc: '9-7-5 Muscle-up, Snatch', moves: [{ key: 'muscle-up', amount: '9-7-5' }, { key: 'snatch', amount: '9-7-5', lb: [135, 95] }] },
  { name: 'Cindy', kind: 'Girl', format: 'AMRAP', minutes: 20, desc: '20분 AMRAP: Pull-up 5, Push-up 10, Air Squat 15', moves: [{ key: 'pull-up', amount: '5' }, { key: 'push-up', amount: '10' }, { key: 'air-squat', amount: '15' }] },
  { name: 'Mary', kind: 'Girl', format: 'AMRAP', minutes: 20, desc: '20분 AMRAP: HSPU 5, Pistol 10, Pull-up 15', moves: [{ key: 'handstand-push-up', amount: '5' }, { key: 'pistol', amount: '10' }, { key: 'pull-up', amount: '15' }] },
  { name: 'Chelsea', kind: 'Girl', format: 'EMOM', minutes: 30, sets: 30, desc: '30분 EMOM: Pull-up 5, Push-up 10, Air Squat 15', moves: [{ key: 'pull-up', amount: '5' }, { key: 'push-up', amount: '10' }, { key: 'air-squat', amount: '15' }] },
  { name: 'Murph', kind: 'Hero', format: 'For Time', desc: '1마일 Run, Pull-up 100, Push-up 200, Squat 300, 1마일 Run (조끼 20/14lb)', moves: [{ key: 'run', amount: '1600' }, { key: 'pull-up', amount: '100' }, { key: 'push-up', amount: '200' }, { key: 'air-squat', amount: '300' }, { key: 'run', amount: '1600' }] },
  { name: 'DT', kind: 'Hero', format: 'For Time', sets: 5, desc: '5라운드: Deadlift 12, Power Clean 9, Push Jerk 6', moves: [{ key: 'deadlift', amount: '12', lb: [155, 105] }, { key: 'power-clean', amount: '9', lb: [155, 105] }, { key: 'push-jerk', amount: '6', lb: [155, 105] }] }
];

export function findBench(name: string): Bench | undefined {
  const n = name.trim().toLowerCase();
  return BENCHMARKS.find((b) => b.name.toLowerCase() === n);
}

export function benchMoves(b: Bench, gender: 'm' | 'f'): Move[] {
  return b.moves.map((m) => {
    const def = findMove(m.key)!;
    return { key: m.key, name: def.en, kind: def.kind, amount: m.amount, kg: m.lb ? String(m.lb[gender === 'f' ? 1 : 0]) : undefined };
  });
}
