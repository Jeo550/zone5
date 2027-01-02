import type { Kind } from './db';

export type Muscle = '대퇴사두' | '둔근' | '햄스트링' | '종아리' | '코어' | '허리' | '가슴' | '광배' | '승모근' | '어깨' | '이두' | '삼두';

export interface MoveDef {
  key: string;
  en: string;
  ko: string;
  kind: Kind;
  muscles: Muscle[];
  alias?: string[]; // 약어·다른 표기 (검색과 와드 붙여넣기 인식에 씀)
}

const M = (en: string, ko: string, kind: Kind, muscles: Muscle[], alias: string[] = []): MoveDef => ({ key: en.toLowerCase().replace(/[^a-z0-9]+/g, '-'), en, ko, kind, muscles, alias });

// 약어 표기는 docs/wod-notation.md 6장 기준
export const MOVES: MoveDef[] = [
  M('Thruster', '스러스터', 'w', ['대퇴사두', '둔근', '어깨'], ['thr', 'th', 'thrusters', '쓰러스터']),
  M('Pull-up', '풀업', 'r', ['광배', '이두'], ['pu', 'kpu', 'kipping pull-up', 'pullup', '턱걸이', '키핑 풀업']),
  M('Chest-to-bar', '체스트 투 바', 'r', ['광배', '이두'], ['c2b', 'ctb', 'c2b pull-up', 'chest to bar pull-up', '체투바', '씨투비']),
  M('Back Squat', '백스쿼트', 'w', ['대퇴사두', '둔근'], ['bs', '백스쿼트', '백 스쿼트']),
  M('Front Squat', '프론트 스쿼트', 'w', ['대퇴사두', '코어'], ['fs', '프런트 스쿼트']),
  M('Overhead Squat', '오버헤드 스쿼트', 'w', ['대퇴사두', '어깨', '코어'], ['ohs', '오헤스']),
  M('Air Squat', '에어 스쿼트', 'r', ['대퇴사두', '둔근'], ['squat', 'air sq', 'bodyweight squat', '스쿼트']),
  M('Deadlift', '데드리프트', 'w', ['햄스트링', '둔근', '허리'], ['dl', 'dead lift', '데드']),
  M('Snatch', '스내치', 'w', ['둔근', '어깨', '승모근'], ['sn', 'squat snatch', 'ss', '스쿼트 스내치', '스내치']),
  M('Power Snatch', '파워 스내치', 'w', ['둔근', '어깨', '승모근'], ['psn', 'p snatch', '파스내']),
  M('Clean', '클린', 'w', ['둔근', '햄스트링', '승모근'], ['squat clean', 'sqcl', 'sc', '스쿼트 클린']),
  M('Power Clean', '파워 클린', 'w', ['둔근', '햄스트링', '승모근'], ['pc', 'pwr clean', '파클']),
  M('Clean & Jerk', '클린 앤 저크', 'w', ['둔근', '어깨', '삼두'], ['c&j', 'cj', 'c+j', 'clean and jerk', '클린앤저크', '클린 저크']),
  M('Push Press', '푸시 프레스', 'w', ['어깨', '삼두'], ['pp', 'push press', '푸쉬 프레스', '푸시프레스']),
  M('Push Jerk', '푸시 저크', 'w', ['어깨', '삼두'], ['pj', '푸쉬 저크', '푸시저크']),
  M('Strict Press', '스트릭트 프레스', 'w', ['어깨', '삼두'], ['sp', 'press', 'shoulder press', 'overhead press', 'ohp', 'military press', '숄더 프레스', '밀리터리 프레스']),
  M('Bench Press', '벤치 프레스', 'w', ['가슴', '삼두'], ['bp', 'bench', '벤치']),
  M('Wall Ball', '월볼', 'w', ['대퇴사두', '어깨'], ['wb', 'wbs', 'wall ball shot', 'wallball', 'wall-ball shot', '월볼샷']),
  M('Kettlebell Swing', '케틀벨 스윙', 'w', ['둔근', '햄스트링'], ['kbs', 'kb swing', 'akbs', 'american kettlebell swing', 'american kb swing', 'swing', '케틀벨스윙', '케벨 스윙', '케틀 스윙']),
  M('Dumbbell Snatch', '덤벨 스내치', 'w', ['둔근', '어깨'], ['dbs', 'db snatch', 'alt db snatch', 'alternating dumbbell snatch', 'dual db snatch', 'double db snatch', '덤벨스내치']),
  M('Sandbag Lunge', '샌드백 런지', 'w', ['대퇴사두', '둔근'], ['sb lunge', 'sandbag lunges', 'sandbag walking lunge']),
  M('Walking Lunge', '워킹 런지', 'r', ['대퇴사두', '둔근'], ['lunge', 'lunges', 'wl', '런지']),
  M('Box Jump', '박스 점프', 'r', ['대퇴사두', '종아리'], ['bj', 'box jumps', '박점', '박스점프']),
  M('Box Jump Over', '박스 점프 오버', 'r', ['대퇴사두', '종아리'], ['bjo', 'bjov', 'box jump overs', 'box jump-over', '박스점프오버']),
  M('Burpee', '버피', 'r', ['가슴', '대퇴사두'], ['bur', 'burpees', '버피']),
  M('Bar-facing Burpee', '바 페이싱 버피', 'r', ['가슴', '대퇴사두'], ['bfb', 'bf burpee', 'bar facing burpee', 'burpee over bar', 'burpee over the bar', 'bob', 'lateral burpee over bar', 'lbo', '바페이싱 버피', '버피 오버 바']),
  M('Toes-to-bar', '토투바', 'r', ['코어', '광배'], ['t2b', 'ttb', 'toes to bar', '티투비', '토우투바']),
  M('Knees-to-elbow', '니투엘보', 'r', ['코어'], ['k2e', 'kte', 'knees to elbows', '니투엘보우']),
  M('Double Under', '더블 언더', 'r', ['종아리'], ['du', 'dus', 'double unders', 'double-under', '쌩쌩이', '더블언더', '이단뛰기']),
  M('Single Under', '싱글 언더', 'r', ['종아리'], ['single unders', 'jump rope', 'singles', '싱글언더', '줄넘기']),
  M('Handstand Push-up', '핸드스탠드 푸시업', 'r', ['어깨', '삼두'], ['hspu', 'khspu', 'kipping hspu', 'handstand push up', '핸스푸', '물구나무 푸시업']),
  M('Handstand Walk', '핸드스탠드 워크', 'd', ['어깨', '코어'], ['hsw', 'hs walk', '물구나무 걷기', '핸드스탠드워크']),
  M('Muscle-up', '머슬업', 'r', ['광배', '가슴', '삼두'], ['mu', 'rmu', 'ring muscle-up', 'ring mu', '링 머슬업', '링머슬업']),
  M('Bar Muscle-up', '바 머슬업', 'r', ['광배', '가슴', '삼두'], ['bmu', 'bar mu', '바머슬업', '바머업']),
  M('Ring Dip', '링 딥', 'r', ['가슴', '삼두'], ['rd', 'ring dips', 'dip', 'dips', '링딥', '딥스']),
  M('Sit-up', '싯업', 'r', ['코어'], ['abmat sit-up', 'abmat', 'situp', '윗몸일으키기', '씻업']),
  M('GHD Sit-up', 'GHD 싯업', 'r', ['코어'], ['ghd', 'ghdsu', 'ghd situp']),
  M('Push-up', '푸시업', 'r', ['가슴', '삼두'], ['push up', 'pushup', 'pushups', '푸쉬업', '팔굽혀펴기']),
  M('Rope Climb', '로프 클라임', 'r', ['광배', '이두'], ['rc', 'rope climbs', '로프', '로프클라임']),
  M('Pistol', '피스톨 스쿼트', 'r', ['대퇴사두', '둔근'], ['pistols', 'pistol squat', 'single-leg squat', '피스톨']),
  M('Burpee Broad Jump', '버피 브로드 점프', 'd', ['대퇴사두', '가슴'], ['bbj', 'burpee broad jumps', '버피 브로드점프']),
  M('Run', '러닝', 'd', ['대퇴사두', '종아리'], ['running', 'r', '런', '달리기', '러닝']),
  M('Row', '로잉', 'd', ['광배', '햄스트링'], ['rowing', 'c2 row', 'erg', '로우', '조정']),
  M('SkiErg', '스키에르그', 'd', ['광배', '삼두', '코어'], ['ski', 'ski erg', '스키', '스키 에르그']),
  M('Bike Erg', '바이크 에르그', 'd', ['대퇴사두'], ['bikeerg', 'be', '바이크에르그']),
  M('Assault Bike', '어썰트 바이크', 'c', ['대퇴사두'], ['ab', 'air bike', 'airbike', 'assault', 'bike', '에어바이크', '어설트 바이크', '바이크']),
  M('Echo Bike', '에코 바이크', 'c', ['대퇴사두'], ['echo', '에코바이크']),
  M('Sled Push', '썰매 밀기', 'd', ['대퇴사두', '둔근'], ['sled push', '슬레드 푸시', '썰매 푸시']),
  M('Sled Pull', '썰매 끌기', 'd', ['광배', '햄스트링'], ['sled pull', 'sled drag', '슬레드 풀', '썰매 풀']),
  M('Farmers Carry', '파머스 캐리', 'd', ['승모근', '코어'], ['farmer carry', 'farmers walk', 'farmer walk', 'fc', '파머스 워크', '파머스캐리']),
  M('Sandbag Carry', '샌드백 캐리', 'd', ['코어', '대퇴사두'], ['sb carry', 'sandbag bear hug carry']),
  // 2026-11-30 추가: 자주 나오는 동작
  M('Strict Pull-up', '스트릭트 풀업', 'r', ['광배', '이두'], ['spu', 'strict pu', 'strict pullup', '스트릭트풀업']),
  M('Jumping Pull-up', '점핑 풀업', 'r', ['광배', '이두'], ['jumping pull up', 'jpu', '점핑풀업']),
  M('Ring Row', '링 로우', 'r', ['광배', '이두'], ['ring rows', '링로우']),
  M('Strict HSPU', '스트릭트 HSPU', 'r', ['어깨', '삼두'], ['shspu', 'strict handstand push-up', '스트릭트 핸스푸']),
  M('Wall Walk', '월 워크', 'r', ['어깨', '코어'], ['ww', 'wbw', 'wall walks', '월워크']),
  M('Handstand Hold', '물구나무 버티기', 'r', ['어깨', '코어'], ['hsh', 'hs hold', 'handstand']),
  M('Legless Rope Climb', '레그리스 로프 클라임', 'r', ['광배', '이두'], ['llrc', 'legless', 'legless rc', '레그리스']),
  M('Triple Under', '트리플 언더', 'r', ['종아리'], ['tu', 'triple unders', '트리플언더']),
  M('Hanging Knee Raise', '행잉 니 레이즈', 'r', ['코어'], ['hkr', 'hlr', 'hanging leg raise', 'knee raise', '행잉 레그레이즈', '니레이즈']),
  M('V-up', '브이업', 'r', ['코어'], ['v up', 'vups', 'v-ups', '브이 업']),
  M('Hollow Rock', '할로우 락', 'r', ['코어'], ['hollow rocks', 'hollow hold', '할로우']),
  M('Plank', '플랭크', 'r', ['코어'], ['plank hold']),
  M('L-sit', 'L 싯', 'r', ['코어'], ['l sit', 'l-sit hold', '엘싯']),
  M('Hand-release Push-up', '핸드 릴리즈 푸시업', 'r', ['가슴', '삼두'], ['hrpu', 'hand release push-up', 'hr push-up', '핸드릴리즈 푸시업']),
  M('Box Step-up', '박스 스텝업', 'r', ['대퇴사두', '둔근'], ['bsu', 'step-up', 'step up', 'step-ups', 'box step up', '스텝업']),
  M('Burpee Box Jump Over', '버피 박스 점프 오버', 'r', ['대퇴사두', '가슴'], ['bbjo', 'burpee box jump', 'burpee box jump-over', 'burpee bjo', '버피 박스점프']),
  M('Back Extension', '백 익스텐션', 'r', ['허리', '둔근'], ['back ext', 'ghd back extension', 'hip extension', '백익스텐션']),
  M('Pegboard', '페그보드', 'r', ['광배', '이두'], ['peg board', 'pegboard climb']),
  M('Hang Power Clean', '행 파워 클린', 'w', ['둔근', '햄스트링', '승모근'], ['hpc', 'hang pc', '행파워클린', '행 파클']),
  M('Hang Clean', '행 클린', 'w', ['둔근', '햄스트링', '승모근'], ['hc', 'hang squat clean', 'hsc', '행클린']),
  M('Hang Power Snatch', '행 파워 스내치', 'w', ['둔근', '어깨', '승모근'], ['hps', 'hang ps', '행파워스내치']),
  M('Hang Snatch', '행 스내치', 'w', ['둔근', '어깨', '승모근'], ['hs', 'hang squat snatch', 'hss', '행스내치']),
  M('Split Jerk', '스플릿 저크', 'w', ['어깨', '삼두'], ['sj', 'spj', '스플릿저크']),
  M('Shoulder to Overhead', '숄더 투 오버헤드', 'w', ['어깨', '삼두'], ['stoh', 's2oh', 'shoulder-to-overhead', '숄투오']),
  M('Ground to Overhead', '그라운드 투 오버헤드', 'w', ['둔근', '어깨', '승모근'], ['g2oh', 'gtoh', 'ground-to-overhead', '그투오']),
  M('Sumo Deadlift High Pull', '스모 데드리프트 하이풀', 'w', ['햄스트링', '승모근', '어깨'], ['sdhp', 'sdlhp', '스모 하이풀']),
  M('Romanian Deadlift', '루마니안 데드리프트', 'w', ['햄스트링', '둔근'], ['rdl', '루마니안', '루마니안 데드']),
  M('Sumo Deadlift', '스모 데드리프트', 'w', ['햄스트링', '둔근', '대퇴사두'], ['sdl', 'sumo dl', '스모 데드']),
  M('Overhead Lunge', '오버헤드 런지', 'w', ['대퇴사두', '어깨', '코어'], ['ohl', 'oh lunge', 'overhead walking lunge', '오버헤드런지']),
  M('Front Rack Lunge', '프론트 랙 런지', 'w', ['대퇴사두', '둔근'], ['frl', 'front rack walking lunge', 'fr lunge']),
  M('Cluster', '클러스터', 'w', ['대퇴사두', '둔근', '어깨'], ['squat clean thruster', 'clusters']),
  M('Good Morning', '굿모닝', 'w', ['햄스트링', '허리'], ['gm', 'good mornings']),
  M('Dumbbell Clean & Jerk', '덤벨 클린 앤 저크', 'w', ['둔근', '어깨'], ['db c&j', 'db clean and jerk', 'db cj', 'dumbbell clean and jerk', 'db hang clean & jerk', 'db hang clean and jerk', 'db hang c&j', 'one arm db hang clean & jerk', 'single arm db clean & jerk']),
  M('Dumbbell Clean', '덤벨 클린', 'w', ['둔근', '햄스트링'], ['db clean', 'db hang clean', 'db hpc', 'db power clean']),
  M('Dumbbell Thruster', '덤벨 스러스터', 'w', ['대퇴사두', '둔근', '어깨'], ['db thruster', 'db thrusters', '덤벨스러스터']),
  M('Dumbbell Box Step-over', '덤벨 박스 스텝 오버', 'w', ['대퇴사두', '둔근'], ['dbso', 'db box step-over', 'db step-over', 'db box step over', 'db step up', 'db box step-up']),
  M('Dumbbell Lunge', '덤벨 런지', 'w', ['대퇴사두', '둔근'], ['db lunge', 'db walking lunge', 'db lunges', 'db ohl', 'db overhead lunge']),
  M('Dumbbell Deadlift', '덤벨 데드리프트', 'w', ['햄스트링', '둔근', '허리'], ['db deadlift', 'db dl', 'dumbbell dl', '덤벨데드']),
  M('Dumbbell Front Squat', '덤벨 프론트 스쿼트', 'w', ['대퇴사두', '코어'], ['db front squat', 'db squat', 'db fs']),
  M('Dumbbell Push Press', '덤벨 푸시 프레스', 'w', ['어깨', '삼두'], ['db push press', 'db pp', 'db shoulder press', 'db press']),
  M('Devil Press', '데빌 프레스', 'w', ['가슴', '둔근', '어깨'], ['devils press', "devil's press", 'db devil press', '데빌프레스']),
  M('Man Maker', '맨 메이커', 'w', ['가슴', '대퇴사두', '어깨'], ['man makers', '맨메이커']),
  M('Turkish Get-up', '터키시 겟업', 'w', ['어깨', '코어'], ['tgu', 'turkish get up', '터키쉬 겟업']),
  M('Russian Kettlebell Swing', '러시안 케틀벨 스윙', 'w', ['둔근', '햄스트링'], ['rkbs', 'russian kb swing', 'russian swing', '러시안 스윙']),
  M('Goblet Squat', '고블렛 스쿼트', 'w', ['대퇴사두', '둔근'], ['goblet', 'kb goblet squat', '고블릿 스쿼트']),
  M('Sandbag Clean', '샌드백 클린', 'w', ['둔근', '햄스트링', '허리'], ['sbc', 'sandbag to shoulder', 'sb2s', 'sandbag over shoulder', 'sbos', '샌드백 투 숄더']),
  M('D-ball Over Shoulder', 'D볼 오버 숄더', 'w', ['둔근', '허리'], ['d-ball', 'dball', 'd ball over shoulder', 'atlas stone', '디볼']),
  M('Row (cal)', '로잉 (칼로리)', 'c', ['광배', '햄스트링'], ['cal row', 'row cal', 'row calories', '칼로리 로잉', '로잉 칼로리']),
  M('SkiErg (cal)', '스키에르그 (칼로리)', 'c', ['광배', '삼두', '코어'], ['cal ski', 'ski cal', 'skierg cal', '칼로리 스키']),
  M('Bike Erg (cal)', '바이크 에르그 (칼로리)', 'c', ['대퇴사두'], ['cal bikeerg', 'bikeerg cal', 'cal bike erg']),
  M('Swim', '수영', 'd', ['광배', '어깨'], ['swimming']),
  M('Ruck', '러킹', 'd', ['대퇴사두', '코어'], ['ruck run', 'rucking']),
  M('Yoke Carry', '요크 캐리', 'd', ['코어', '승모근'], ['yoke'])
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
    let score = -9;
    if (isCho) {
      const ch = chosung(m.ko);
      if (ch.startsWith(k)) score = 0;
      else if (ch.includes(k)) score = 2;
    } else if (aliasHit(m, k) === 0) score = -1; // 약어가 딱 맞으면 맨 위
    else if (ko.startsWith(k) || en.startsWith(qq)) score = 0;
    else if (ko.includes(k) || en.replace(/[^a-z0-9]/g, '').includes(k.replace(/[^a-z0-9가-힣]/g, ''))) score = 1;
    else if (aliasHit(m, k) === 1) score = 2;
    if (score >= -1) scored.push({ m, score });
  }
  return scored.sort((a, b) => a.score - b.score).slice(0, limit).map((s) => s.m);
}

// 약어 검색: 정확히 같으면 0, 앞부분이 같으면 1 (약어는 2글자 이상부터)
function aliasHit(m: MoveDef, k: string): number {
  const q = k.replace(/[^a-z0-9가-힣&]/g, '');
  if (!q || !m.alias) return -1;
  let hit = -1;
  for (const a of m.alias) {
    const aa = a.toLowerCase().replace(/[^a-z0-9가-힣&]/g, '');
    if (aa === q) return 0;
    if (q.length >= 2 && aa.startsWith(q)) hit = 1;
  }
  return hit;
}

export function findMove(key: string): MoveDef | undefined {
  return MOVES.find((m) => m.key === key);
}
