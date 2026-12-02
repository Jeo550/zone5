import type { Workout } from './db';

// 체조 기술 사다리: 와드에 들어간 동작 이름으로 어디까지 해냈는지 자동으로 채운다.
// 스케일로 저장한 와드는 그 동작을 해낸 걸로 치지 않는다 (밴드·점프 버전일 수 있어서). 원래 쉬운 버전 동작은 스케일이어도 인정.

export interface Rung { key: string[]; name: string; score: number }
export interface Ladder { id: string; axis: 'PULL' | 'PUSH'; title: string; rungs: Rung[] }

const R = (name: string, score: number, ...key: string[]): Rung => ({ name, score, key });
export const LADDERS: Ladder[] = [
  { id: 'pull', axis: 'PULL', title: 'PULL-UP', rungs: [
    R('Ring Row', 15, 'ring-row'), R('Jumping Pull-up', 25, 'jumping-pull-up'), R('Strict Pull-up', 45, 'strict-pull-up'),
    R('Kipping Pull-up', 55, 'pull-up'), R('Chest-to-bar', 70, 'chest-to-bar'), R('Bar Muscle-up', 85, 'bar-muscle-up'), R('Ring Muscle-up', 100, 'muscle-up')
  ] },
  { id: 'climb', axis: 'PULL', title: 'ROPE', rungs: [R('Rope Climb', 60, 'rope-climb'), R('Legless Rope Climb', 90, 'legless-rope-climb'), R('Pegboard', 100, 'pegboard')] },
  { id: 'core', axis: 'PULL', title: 'HANGING CORE', rungs: [R('Hanging Knee Raise', 30, 'hanging-knee-raise'), R('Knees-to-elbow', 50, 'knees-to-elbow'), R('Toes-to-bar', 75, 'toes-to-bar')] },
  { id: 'hand', axis: 'PUSH', title: 'HANDSTAND', rungs: [
    R('Push-up', 20, 'push-up', 'hand-release-push-up'), R('Wall Walk', 40, 'wall-walk'), R('Handstand Hold', 45, 'handstand-hold'),
    R('Kipping HSPU', 70, 'handstand-push-up'), R('Strict HSPU', 85, 'strict-hspu'), R('Handstand Walk', 100, 'handstand-walk')
  ] },
  { id: 'dip', axis: 'PUSH', title: 'DIP', rungs: [R('Ring Dip', 70, 'ring-dip')] },
  { id: 'legs', axis: 'PUSH', title: 'LEGS', rungs: [R('Air Squat', 20, 'air-squat'), R('Box Jump', 40, 'box-jump', 'box-jump-over'), R('Pistol', 75, 'pistol')] }
];

const EASY = new Set(['ring-row', 'jumping-pull-up', 'hanging-knee-raise', 'push-up', 'hand-release-push-up', 'air-squat', 'box-jump', 'box-jump-over', 'wall-walk', 'handstand-hold']);

// 사다리별로 각 단계를 처음 해낸 날
export function ladderState(ws: Workout[], l: Ladder): { rung: Rung; first?: string }[] {
  const first = new Map<string, string>();
  for (const w of ws) for (const m of w.moves) {
    if (!w.rx && !EASY.has(m.key)) continue;
    const d = first.get(m.key); if (!d || w.date < d) first.set(m.key, w.date);
  }
  return l.rungs.map((rung) => ({ rung, first: rung.key.map((k) => first.get(k)).filter(Boolean).sort()[0] }));
}

// 해낸 가장 높은 단계
export function ladderTop(ws: Workout[], l: Ladder): { rung: Rung; first: string } | null {
  const st = ladderState(ws, l).filter((x) => x.first);
  const top = st[st.length - 1];
  return top ? { rung: top.rung, first: top.first! } : null;
}
