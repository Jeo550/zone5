import type { Kind } from './db';

export type Muscle = '대퇴사두' | '둔근' | '햄스트링' | '종아리' | '코어' | '허리' | '가슴' | '광배' | '승모근' | '어깨' | '이두' | '삼두';

export interface MoveDef {
  key: string;
  en: string;
  ko: string;
  kind: Kind;
  muscles: Muscle[];
}

const M = (en: string, ko: string, kind: Kind, muscles: Muscle[]): MoveDef => ({ key: en.toLowerCase().replace(/[^a-z0-9]+/g, '-'), en, ko, kind, muscles });

export const MOVES: MoveDef[] = [
  M('Thruster', '스러스터', 'w', ['대퇴사두', '둔근', '어깨']),
  M('Pull-up', '풀업', 'r', ['광배', '이두']),
  M('Chest-to-bar', '체스트 투 바', 'r', ['광배', '이두']),
  M('Back Squat', '백스쿼트', 'w', ['대퇴사두', '둔근']),
  M('Front Squat', '프론트 스쿼트', 'w', ['대퇴사두', '코어']),
  M('Overhead Squat', '오버헤드 스쿼트', 'w', ['대퇴사두', '어깨', '코어']),
  M('Air Squat', '에어 스쿼트', 'r', ['대퇴사두', '둔근']),
  M('Deadlift', '데드리프트', 'w', ['햄스트링', '둔근', '허리']),
  M('Snatch', '스내치', 'w', ['둔근', '어깨', '승모근']),
  M('Power Snatch', '파워 스내치', 'w', ['둔근', '어깨', '승모근']),
  M('Clean', '클린', 'w', ['둔근', '햄스트링', '승모근']),
  M('Power Clean', '파워 클린', 'w', ['둔근', '햄스트링', '승모근']),
  M('Clean & Jerk', '클린 앤 저크', 'w', ['둔근', '어깨', '삼두']),
  M('Push Press', '푸시 프레스', 'w', ['어깨', '삼두']),
  M('Push Jerk', '푸시 저크', 'w', ['어깨', '삼두']),
  M('Strict Press', '스트릭트 프레스', 'w', ['어깨', '삼두']),
  M('Bench Press', '벤치 프레스', 'w', ['가슴', '삼두']),
  M('Wall Ball', '월볼', 'w', ['대퇴사두', '어깨']),
  M('Kettlebell Swing', '케틀벨 스윙', 'w', ['둔근', '햄스트링']),
  M('Dumbbell Snatch', '덤벨 스내치', 'w', ['둔근', '어깨']),
  M('Sandbag Lunge', '샌드백 런지', 'w', ['대퇴사두', '둔근']),
  M('Walking Lunge', '워킹 런지', 'r', ['대퇴사두', '둔근']),
  M('Box Jump', '박스 점프', 'r', ['대퇴사두', '종아리']),
  M('Box Jump Over', '박스 점프 오버', 'r', ['대퇴사두', '종아리']),
  M('Burpee', '버피', 'r', ['가슴', '대퇴사두']),
  M('Bar-facing Burpee', '바 페이싱 버피', 'r', ['가슴', '대퇴사두']),
  M('Toes-to-bar', '토투바', 'r', ['코어', '광배']),
  M('Knees-to-elbow', '니투엘보', 'r', ['코어']),
  M('Double Under', '더블 언더', 'r', ['종아리']),
  M('Single Under', '싱글 언더', 'r', ['종아리']),
  M('Handstand Push-up', '핸드스탠드 푸시업', 'r', ['어깨', '삼두']),
  M('Handstand Walk', '핸드스탠드 워크', 'd', ['어깨', '코어']),
  M('Muscle-up', '머슬업', 'r', ['광배', '가슴', '삼두']),
  M('Bar Muscle-up', '바 머슬업', 'r', ['광배', '가슴', '삼두']),
  M('Ring Dip', '링 딥', 'r', ['가슴', '삼두']),
  M('Sit-up', '싯업', 'r', ['코어']),
  M('GHD Sit-up', 'GHD 싯업', 'r', ['코어']),
  M('Push-up', '푸시업', 'r', ['가슴', '삼두']),
  M('Rope Climb', '로프 클라임', 'r', ['광배', '이두']),
  M('Pistol', '피스톨 스쿼트', 'r', ['대퇴사두', '둔근']),
  M('Burpee Broad Jump', '버피 브로드 점프', 'd', ['대퇴사두', '가슴']),
  M('Run', '러닝', 'd', ['대퇴사두', '종아리']),
  M('Row', '로잉', 'd', ['광배', '햄스트링']),
  M('SkiErg', '스키에르그', 'd', ['광배', '삼두', '코어']),
  M('Bike Erg', '바이크 에르그', 'd', ['대퇴사두']),
  M('Assault Bike', '어썰트 바이크', 'c', ['대퇴사두']),
  M('Echo Bike', '에코 바이크', 'c', ['대퇴사두']),
  M('Sled Push', '썰매 밀기', 'd', ['대퇴사두', '둔근']),
  M('Sled Pull', '썰매 끌기', 'd', ['광배', '햄스트링']),
  M('Farmers Carry', '파머스 캐리', 'd', ['승모근', '코어']),
  M('Sandbag Carry', '샌드백 캐리', 'd', ['코어', '대퇴사두'])
];

export const KIND = {
  w: { label: '횟수 + 무게', amountLabel: '횟수', ph: '예: 21-15-9', unit: '회', weight: true, hint: '횟수와 무게를 적어요' },
  r: { label: '횟수만', amountLabel: '횟수', ph: '예: 50', unit: '회', weight: false, hint: '무게가 필요 없어서 횟수만 적어요' },
  d: { label: '거리', amountLabel: '거리 (m)', ph: '예: 1000', unit: 'm', weight: false, hint: '거리만 적어요' },
  c: { label: '칼로리', amountLabel: '칼로리', ph: '예: 20', unit: 'cal', weight: false, hint: '칼로리만 적어요' }
} as const;

const CHO = ['ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];

export function chosung(str: string): string {
  return str
    .split('')
    .map((ch) => {
      const c = ch.charCodeAt(0) - 0xac00;
      return c >= 0 && c <= 11171 ? CHO[Math.floor(c / 588)] : ch;
    })
    .join('')
    .replace(/\s/g, '');
}

export function searchMoves(q: string, limit = 6): MoveDef[] {
  const qq = q.trim().toLowerCase();
  if (!qq) return [];
  const isCho = qq.split('').every((ch) => CHO.includes(ch));
  const k = qq.replace(/\s/g, '');
  const scored: { m: MoveDef; score: number }[] = [];
  for (const m of MOVES) {
    const en = m.en.toLowerCase();
    const ko = m.ko.replace(/\s/g, '');
    let score = -1;
    if (isCho) {
      const ch = chosung(m.ko);
      if (ch.startsWith(k)) score = 0;
      else if (ch.includes(k)) score = 2;
    } else if (ko.startsWith(k) || en.startsWith(qq)) score = 0;
    else if (ko.includes(k) || en.replace(/[^a-z0-9]/g, '').includes(k.replace(/[^a-z0-9가-힣]/g, ''))) score = 1;
    if (score >= 0) scored.push({ m, score });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((s) => s.m);
}

export function findMove(key: string): MoveDef | undefined {
  return MOVES.find((m) => m.key === key);
}
