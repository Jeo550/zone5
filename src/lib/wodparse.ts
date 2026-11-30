// 와드 글자(붙여넣기, 사진 글자 인식 결과)를 형식, 라운드, 동작, 무게로 바꾼다.
// 표기 규칙은 docs/wod-notation.md 11장 기준.
import type { Move } from './db';
import { MOVES, type MoveDef } from './movements';
import { BENCHMARKS, benchMoves, type Bench } from './benchmarks';

export interface ParsedWod {
  format: 'For Time' | 'AMRAP' | 'EMOM' | 'Tabata' | '근력';
  name: string;
  sets: number;
  capMin?: number;
  every?: number;
  rm?: number;
  moves: Move[];
  unknown: string[]; // 동작 사전에 없어서 직접 추가로 넣은 줄
  bench?: Bench;
  converted: boolean; // kg를 lb로 바꿨는지
  notes: string[]; // 앱에 그대로 못 넣어서 사용자에게 알려 줄 것
}

type G = 'm' | 'f';

// ── 글자 정리 ────────────────────────────────────────
const norm = (s: string) =>
  s
    .replace(/[“”]/g, '"')
    .replace(/[‘’`´]/g, "'")
    .replace(/[–—−~〜]/g, '-')
    .replace(/[×✕]/g, 'x')
    .replace(/[：]/g, ':')
    .replace(/[／]/g, '/')
    .replace(/[＠]/g, '@')
    .replace(/ /g, ' ');

// 단어 단위로 쪼개고 끝의 복수형 s를 뗀다 ("Pull-ups" → pull, up)
const tokens = (s: string): string[] =>
  s
    .toLowerCase()
    .replace(/&/g, ' & ')
    .split(/[^a-z0-9가-힣&]+/)
    .filter(Boolean)
    .map((w) => (/(ch|sh|x|ss)es$/.test(w) ? w.slice(0, -2) : w.length > 2 && /[a-z]s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w));

// ── 동작 사전 ────────────────────────────────────────
let DICT: Map<string, MoveDef> | null = null;
function dict(): Map<string, MoveDef> {
  if (DICT) return DICT;
  const out = new Map<string, MoveDef>();
  const add = (txt: string, def: MoveDef) => {
    const join = tokens(txt).join('');
    if (join.length < 2 && !/[가-힣]/.test(join)) return; // 한 글자 영문 약어는 너무 위험
    if (!out.has(join)) out.set(join, def);
  };
  for (const m of MOVES) { add(m.en, m); add(m.ko, m); }
  for (const m of MOVES) for (const a of m.alias || []) add(a, m);
  DICT = out;
  return DICT;
}

// 글자 안에서 가장 긴 동작 이름을 찾는다
function findMoveIn(text: string): { def: MoveDef; rest: string } | null {
  const t = tokens(text);
  if (!t.length) return null;
  let best: { def: MoveDef; len: number; i: number; j: number } | null = null;
  const d = dict();
  // 긴 표기부터 맞춘다 ("box jump over"가 "box jump"보다 먼저)
  for (let i = 0; i < t.length; i++) {
    let acc = '';
    for (let j = i; j < Math.min(t.length, i + 6); j++) {
      acc += t[j];
      const def = d.get(acc);
      if (def && (!best || acc.length > best.len)) best = { def, len: acc.length, i, j };
    }
  }
  if (!best) return null;
  const rest = [...t.slice(0, best.i), ...t.slice(best.j + 1)].join(' ');
  return { def: best.def, rest };
}

const byKey = (k: string) => MOVES.find((m) => m.key === k)!;
// 칼로리로 적힌 유산소는 칼로리 버전 동작으로
const CAL_OF: Record<string, string> = { row: 'row-cal-', skierg: 'skierg-cal-', 'bike-erg': 'bike-erg-cal-' };
// 거리 동작인데 칼로리가 아니면 그대로, 칼로리 동작에 거리가 오면 거리 버전으로
const DIST_OF: Record<string, string> = { 'row-cal-': 'row', 'skierg-cal-': 'skierg', 'bike-erg-cal-': 'bike-erg', 'assault-bike': 'bike-erg', 'echo-bike': 'bike-erg' };

// ── 무게 ─────────────────────────────────────────────
const KB_KG: Record<number, number> = { 4: 10, 6: 14, 8: 18, 9: 20, 12: 26, 14: 30, 16: 35, 20: 44, 22.5: 50, 24: 53, 32: 70 };
function kgToLb(kg: number, small: boolean): number {
  if (small && KB_KG[kg]) return KB_KG[kg];
  const lb = kg * 2.20462;
  return small || lb < 30 ? Math.round(lb) : Math.round(lb / 5) * 5;
}
const fmt = (n: number) => String(Math.round(n * 10) / 10);

interface W { m: string; f: string; kg: boolean }

// 한 줄에서 무게 표기를 찾아 떼어 낸다
function takeWeight(line: string): { w?: W; rest: string } {
  const U = '(lbs?|#|kg|kgs|pood|pd|파운드|킬로)';
  // 95/65 lb, 43/30kg, 1.5/1 pood, (95/65)
  let r = new RegExp(`\\(?\\s*@?\\s*(\\d+(?:\\.\\d+)?)\\s*${U}?\\s*/\\s*(\\d+(?:\\.\\d+)?)\\s*${U}?\\s*\\)?`, 'i');
  let mt = line.match(r);
  if (mt) {
    const u = (mt[2] || mt[4] || '').toLowerCase();
    return { w: unit(mt[1], mt[3], u), rest: line.replace(mt[0], ' ') };
  }
  // ♂ 95 ♀ 65 (한 줄 안)
  mt = line.match(/♂\s*(\d+(?:\.\d+)?)\s*-?\s*(lbs?|#|kg)?[^♀\d]*♀\s*(\d+(?:\.\d+)?)\s*-?\s*(lbs?|#|kg)?/i);
  if (mt) return { w: unit(mt[1], mt[3], (mt[2] || mt[4] || '').toLowerCase()), rest: line.replace(mt[0], ' ') };
  mt = line.match(/♀\s*(\d+(?:\.\d+)?)\s*-?\s*(lbs?|#|kg)?[^♂\d]*♂\s*(\d+(?:\.\d+)?)\s*-?\s*(lbs?|#|kg)?/i);
  if (mt) return { w: unit(mt[3], mt[1], (mt[2] || mt[4] || '').toLowerCase()), rest: line.replace(mt[0], ' ') };
  // @135, 135#, 135 lb, 60kg
  r = new RegExp(`@\\s*(\\d+(?:\\.\\d+)?)\\s*${U}?|(\\d+(?:\\.\\d+)?)\\s*-?\\s*${U}`, 'i');
  mt = line.match(r);
  if (mt) {
    const v = mt[1] || mt[3];
    const u = (mt[2] || mt[4] || '').toLowerCase();
    return { w: unit(v, v, u), rest: line.replace(mt[0], ' ') };
  }
  return { rest: line };
}
function unit(m: string, f: string, u: string): W {
  if (/pood|pd/.test(u)) return { m: String(Math.round(Number(m) * 16)), f: String(Math.round(Number(f) * 16)), kg: true };
  return { m, f, kg: /kg|킬로/.test(u) };
}
function weightFor(w: W, g: G, small: boolean): { v: string; conv: boolean } {
  const raw = g === 'f' ? w.f : w.m;
  const v = w.kg ? raw.split(',').map((x) => fmt(kgToLb(Number(x), small))).join(',') : raw;
  // 사진 글자를 잘못 읽어 말이 안 되는 무게(덤벨 506lb 등)는 넣지 않는다
  const limit = small ? 200 : 800;
  if (v.split(',').some((x) => !(Number(x) > 0) || Number(x) > limit)) return { v: '', conv: false };
  return { v, conv: w.kg };
}

// ── 형식 ─────────────────────────────────────────────
const NUM = '(\\d+)';
function detectFormat(all: string, p: ParsedWod) {
  const t = all.toLowerCase().replace(/\n/g, ' ¶ '); // 줄을 넘어 숫자를 잘못 잇지 않게
  let m: RegExpMatchArray | null;
  if (/tabata|타바타|:20\s*\/\s*:10|20\s*초\s*운동/.test(t)) { p.format = 'Tabata'; p.sets = 8; }
  else if ((m = t.match(/\be(\d+)\s*mom\b(?:\s*(x|for)?\s*(\d+)\s*(min(?:ute)?s?|분|'|rounds?|라운드|sets?|세트)?)?/))) {
    p.format = 'EMOM'; p.every = Number(m[1]);
    if (m[3]) {
      const n = Number(m[3]);
      const asRounds = /round|라운드|set|세트/.test(m[4] || '') || (m[2] === 'x' && !/min|분|'/.test(m[4] || ''));
      p.sets = asRounds ? n : Math.max(1, Math.round(n / p.every));
    }
  } else if ((m = t.match(/every\s*(\d+)\s*(?::00|min(?:ute)?s?|')\s*(?:x|for)\s*(\d+)\s*(min|minute|rounds?|sets?|')?/))) {
    p.format = 'EMOM'; p.every = Number(m[1]);
    p.sets = /min|'/.test(m[3] || '') ? Math.max(1, Math.round(Number(m[2]) / p.every)) : Number(m[2]);
  } else if ((m = t.match(/(\d+)\s*분\s*마다\s*(?:x\s*)?(\d+)\s*(라운드|세트|분)?/))) {
    p.format = 'EMOM'; p.every = Number(m[1]);
    p.sets = m[3] === '분' ? Math.max(1, Math.round(Number(m[2]) / p.every)) : Number(m[2]);
  } else if ((m = t.match(new RegExp(`(?:emom|엠옴|every minute on the minute)\\s*(?:x|for|in)?\\s*${NUM}|${NUM}\\s*(?:min(?:ute)?s?|분|')?\\s*(?:emom|엠옴)`)))) {
    p.format = 'EMOM'; p.sets = Number(m[1] || m[2]); p.every = 1;
  } else if (/death\s*by/.test(t)) { p.format = 'EMOM'; p.every = 1; p.sets = 1; }
  else if ((m = t.match(new RegExp(`(?:amrap|암랩)\\s*(?:in|of)?\\s*:?\\s*${NUM}|${NUM}\\s*(?:min(?:ute)?s?|분|')?\\s*(?:amrap|암랩)|as many (?:rounds|reps)[^\\d]{0,40}?${NUM}\\s*min`)))) {
    p.format = 'AMRAP'; p.capMin = Number(m[1] || m[2] || m[3]);
  } else if (/\bamrap\b|암랩/.test(t)) p.format = 'AMRAP';
  else if (/\b[1-9]\s*rm\b|build to|find (?:a |your )?(?:heavy|max|1rm)|for load|\bmax (?:load|lift)|\d+\s*x\s*\d+\s*@|^\s*\d+\s*x\s*\d+\s*$|(\d+-){3,}\d+\s*$|근력|스트렝스|strength/m.test(t) && !/for time|포타임|rft/.test(t)) {
    p.format = '근력';
    if ((m = t.match(/\b([135])\s*rm\b/))) p.rm = Number(m[1]);
  }
  // 타임캡
  if (!p.capMin && (m = t.match(/(?:\btc|time\s*cap|\bcap|캡|타임캡|제한\s*시간)\s*[:=]?\s*(\d+)|(\d+)\s*(?:min(?:ute)?s?|분|')\s*(?:time\s*)?cap/))) p.capMin = Number(m[1] || m[2]);
  // 인터벌 "2min On / 2min Off": 앱에는 AMRAP(한 구간 시간) × 라운드로 넣는다
  if ((m = t.match(/(\d+)\s*(?:min(?:ute)?s?|분|')\s*(?:on|work|운동)\s*[/,]?\s*(\d+)\s*(?:min(?:ute)?s?|분|')\s*(?:off|rest|휴식)/))) {
    p.format = 'AMRAP'; p.capMin = Number(m[1]);
    p.notes.push(`${m[1]}분 운동 / ${m[2]}분 휴식 인터벌이라 ${m[1]}분 AMRAP으로 넣었어요`);
  }
  const amraps = t.match(/amrap|암랩/g);
  if (amraps && amraps.length > 1) p.notes.push(`AMRAP이 ${amraps.length}개인 와드라 동작을 모두 넣고 시간은 첫 번째 것으로 넣었어요`);
  if (/team of \d|teams? of|partner|파트너|\d\s*인\s*1?\s*팀|synchro|싱크로/.test(t)) p.notes.push('팀 와드예요. 기록에서 팀을 골라 주세요');
  // 라운드
  if (p.format !== 'EMOM' && p.format !== 'Tabata' && (m = t.match(/(\d+)\s*(?:rounds?\s*(?:for time|of|:)?|rft\b|r\b(?![a-z])|라운드|rds?\b|sets?\s*(?:of|:)|세트)/))) p.sets = Number(m[1]);
}

// 형식·헤더 줄인지 (동작 줄이 아님)
const HEADER = /^(?:wod|metcon|met-con|conditioning|for time|포타임|ft|amrap|emom|e\dmom|tabata|타바타|암랩|엠옴|rx|rx\+|rx'd|scaled?|time\s*cap|tc|cap|캡|타임캡|rest|휴식|then|그리고|team|teams? of \d|partner|in teams|ygig|buy[- ]?in|cash[- ]?out|tiebreak|tb|score|기록|notes?|coach|코치|오늘의\s*와드|today'?s?\s*wod)\b/i;
const SECTION_STOP = /^(?:scaled?|scaling|스케일|비기너|beginner|foundations?|intermediate|masters|teens?|adaptive|sc\s*[:)]|bg\s*[:)]|b\s*그룹|c\s*그룹)\b/i;
const SKIP_BLOCK = /^(?:warm[- ]?up|w\/u|wu|웜업|워밍업|워업|cool[- ]?down|쿨다운|mobility|모빌리티|stretch|스트레칭|accessory|accessories|보조|core|코어|abs|복근|gymnastics skill)\b/i;
// 휴대폰 화면 캡처, 카페·인스타 글에 섞여 들어오는 줄
const JUNK = /(?:^\d{1,2}:\d{2}\s|\d{2}:\d{2}:\d{2}|\d{4}\.\d{1,2}\.\d{1,2}|조회\s*\d|좋아요|댓글|목록으로|구독|채팅|café|cafe|광고|^ad$|팝업|공유하기|보러가기|이웃)/i;
// "1. Warm up", "2.Core", "3. Team of 2" 같은 번호 붙은 파트 제목
const NUMBERED = /^\d{1,2}\s*[.)]\s*/;
const STRENGTH_BLOCK = /^(?:[a-d][.)]\s*)?(?:strength|근력|스트렝스|weightlifting|역도|skill|스킬)\b/i;
const WOD_BLOCK = /^(?:[a-d][.)]\s*)?(?:wod|metcon|met-con|conditioning|오늘의\s*와드|와드|본\s*운동)\b/i;

// ── 줄 하나 → 동작 ────────────────────────────────────
interface Line { amount?: string; amtM?: string; amtF?: string; unit?: string; def?: MoveDef; raw: string; w?: W }
function parseLine(raw: string, g: G): Line | null {
  let line = raw.replace(/^[\s\-•·*▶▷►→>]+/, '').replace(/^\(?\d+[.)]\s+(?=\D)/, '').replace(/#\S+/g, '').trim();
  if (!line) return null;
  const out: Line = { raw: line };
  // 맨 앞 횟수/거리/칼로리: 21-15-9, 20/15 cal, 400m, 1k, 50', 1 mile, 30초
  const lead = line.match(/^(\d+(?:\.\d+)?(?:\s*-\s*\d+)*)(?:\s*\/\s*(\d+(?:\.\d+)?))?\s*(cal(?:orie)?s?|칼로리|kcal|km|k\b|m\b|meters?|미터|mile?s?|마일|ft\b|feet|'|회|reps?|개|x\b)?\s*/i);
  if (lead && lead[0].trim()) {
    out.amtM = lead[1].replace(/\s/g, '');
    out.amtF = lead[2] || out.amtM;
    out.unit = (lead[3] || '').toLowerCase();
    line = line.slice(lead[0].length);
  }
  const wt = takeWeight(line);
  out.w = wt.w;
  line = wt.rest;
  // 뒤에 오는 횟수: "Thruster x 21", "스러스터 21회", "Row 500m"
  if (!out.amtM) {
    const tail = line.match(/(?:x\s*)?(\d+(?:\.\d+)?(?:\s*-\s*\d+)*)(?:\s*\/\s*(\d+))?\s*(cal(?:orie)?s?|칼로리|km|k\b|m\b|meters?|미터|mile?s?|ft\b|'|회|reps?|개)?\s*$/i);
    if (tail && tail[0].trim()) {
      out.amtM = tail[1].replace(/\s/g, ''); out.amtF = tail[2] || out.amtM; out.unit = (tail[3] || '').toLowerCase();
      line = line.slice(0, line.length - tail[0].length);
    }
  }
  // cal이 동작 이름 앞에 붙은 경우 (20/15 Cal Row) 이미 unit에 들어감. 이름 안의 "cal"도 확인
  if (!out.unit && /\bcal(?:orie)?s?\b|칼로리/i.test(line)) out.unit = 'cal';
  const hit = findMoveIn(line);
  if (hit) out.def = hit.def;
  else if (/^\s*r\s*$/i.test(line) && /^(m|k|km|meters?|미터|mile)/.test(out.unit || '')) out.def = byKey('run');
  if (!out.def && !out.amtM) return null;
  // 횟수 결정
  let a = g === 'f' ? out.amtF : out.amtM;
  const u = out.unit || '';
  if (out.def && a) {
    if (/^cal|칼로리|kcal/.test(u)) {
      const k = CAL_OF[out.def.key];
      if (k) out.def = byKey(k);
      else if (out.def.kind === 'd') out.def = byKey('assault-bike');
    } else if (out.def.kind === 'c' && /^(m|k|km|meter|미터|mile|마일)/.test(u)) {
      out.def = byKey(DIST_OF[out.def.key] || 'bike-erg');
    }
    if (out.def.kind === 'd') {
      const n = Number(a);
      if (/^(k|km)$/.test(u)) a = String(Math.round(n * 1000));
      else if (/mile|마일/.test(u)) a = String(Math.round(n * 1600));
      else if (u === 'ft' || u === 'feet' || u === "'") a = String(Math.round(n * 0.3048));
    }
  }
  out.amount = a;
  return out;
}

// "10 min AMRAP: 10 T2B / 15 WB / 200m R" 같은 한 줄 와드를 줄로 나눈다
const FMT_WORD = /amrap|emom|e\dmom|for time|rft|rounds?|라운드|암랩|엠옴|포타임|tabata|타바타|death by|every/i;
function splitLine(l: string): string[] {
  // EMOM 분 표시 "Min 1:", "1분:", "Odd:", "홀수분:" 은 떼어 낸다
  l = l.replace(/^(?:min(?:ute)?\s*\d+(?:\s*-\s*\d+)?|\d+\s*(?:분|min(?:ute)?)\s*(?:차)?|odd|even|홀수\s*분?|짝수\s*분?|[a-d]\d)\s*[:.)-]\s*/i, '');
  if (/^\s*(♀|♂|w|m|f|여자?|남자?|women|men|female|male)\s*[:.)]?\s*\d/i.test(l)) return [l];
  const out: string[] = [];
  const c = l.match(/^([^:]{2,40}):\s*(\S.*)$/);
  if (c && FMT_WORD.test(c[1]) && findMoveIn(c[2])) { out.push(c[1]); l = c[2]; }
  const parts = l.split(/\s+\/\s+|\s*\|\s*|,\s*(?=\d)|\s+>\s+|\s*→\s*/).map((x) => x.trim()).filter(Boolean);
  // 숫자로 시작하는 조각이 여러 개일 때만 나눈다 (95/65, "Clean, Jerk"는 그대로)
  if (parts.length > 1 && parts.filter((x) => /^\d/.test(x) && findMoveIn(x)).length >= 2) out.push(...parts);
  else out.push(l);
  return out;
}

// ── 전체 ────────────────────────────────────────────
export function parseWod(input: string, g: G): ParsedWod {
  const p: ParsedWod = { format: 'For Time', name: '', sets: 1, moves: [], unknown: [], converted: false, notes: [] };
  const text = norm(input)
    .replace(/(\d)[.,](\d{3})(?=\s*(?:\/|m\b|meters?|cal))/gi, '$1$2') // 1,000/900m → 1000/900m
    .replace(/(\d)\s*[Il]b\b/g, '$1lb'); // 사진 글자 인식에서 lb가 Ib로 나오는 경우
  let lines = text.split(/\r?\n|;/).map((l) => l.trim()).filter(Boolean).flatMap(splitLine);

  // 벤치마크 이름만 있거나 맨 위에 벤치마크 이름이 있으면
  const first = lines[0]?.replace(/["'“”:]/g, '').trim().toLowerCase();
  const bench = BENCHMARKS.find((b) => b.name.toLowerCase() === first);

  // 블록 나누기: 웜업·보조는 빼고, 근력과 와드가 같이 있으면 와드 블록
  const blocks: { kind: 'skip' | 'strength' | 'wod' | 'plain'; lines: string[] }[] = [{ kind: 'plain', lines: [] }];
  let numbered = false;
  for (const l of lines) {
    if (JUNK.test(l)) continue;
    let h = l.replace(/^[\s\-•*]+/, '');
    const after = h.replace(NUMBERED, '');
    const isNum = NUMBERED.test(h) && !findMoveIn(after) && (!/^\d/.test(after) || after.trim().length <= 3);
    if (isNum) { h = h.replace(NUMBERED, ''); numbered = true; }
    if (SKIP_BLOCK.test(h)) blocks.push({ kind: 'skip', lines: [] });
    else if (WOD_BLOCK.test(h)) blocks.push({ kind: 'wod', lines: [h] });
    else if (STRENGTH_BLOCK.test(h)) blocks.push({ kind: 'strength', lines: [h] });
    else if (isNum) blocks.push({ kind: 'plain', lines: [h] }); // 이름 없는 번호 파트 ("3. Team of 2")
    else blocks[blocks.length - 1].lines.push(l);
  }
  const has = (b: { lines: string[] }) => b.lines.some((x) => findMoveIn(x));
  const wodB = blocks.filter((b) => b.kind === 'wod' && has(b));
  // 번호 파트로 나뉜 글이면 웜업·근력이 아닌 마지막 파트, 아니면 웜업만 뺀 전체
  const lastPlain = [...blocks].reverse().find((b) => b.kind === 'plain' && has(b));
  if (wodB.length) lines = wodB.flatMap((b) => b.lines);
  else if (numbered && lastPlain) lines = lastPlain.lines;
  else {
    const keep = blocks.filter((b) => b.kind !== 'skip');
    const nonStr = keep.filter((b) => b.kind !== 'strength' && has(b));
    lines = (nonStr.length ? nonStr : keep).flatMap((b) => b.lines);
  }
  // 메모 줄 (#, *, ※ 로 시작) 은 동작으로 읽지 않는다
  lines = lines.filter((l) => !/^\s*[#*※]/.test(l));

  // Rx 아래 스케일 부분은 뺀다
  const stop = lines.findIndex((l, i) => i > 0 && SECTION_STOP.test(l.replace(/^[\s\-•*(]+/, '')));
  if (stop > 0) lines = lines.slice(0, stop);
  const body = lines.join('\n');

  detectFormat(body, p);

  let scheme = ''; // 21-15-9 같은 공통 횟수
  let pendW: W | null = null; // ♀/♂ 무게 줄 (동작 뒤에 따로 나오는 경우)
  let wM: string[] = [], wF: string[] = [], wKg = false;
  for (const l of lines) {
    const low = l.toLowerCase();
    // 공통 횟수 줄: "21-15-9", "21-15-9 reps of:", "50-40-30-20-10"
    const sm = low.match(/^(?:for time\s*:?\s*)?(\d+(?:\s*-\s*\d+){1,})\s*(?:reps?|회)?\s*(?:of|for time)?\s*:?\s*(.*)$/);
    // "3-5 Bar Muscle-up", "10-15 T2B"처럼 숫자 두 개는 범위일 수 있어서, 뒤에 동작이 하나만 오면 그 동작 횟수로만 본다
    if (sm && sm[1].split('-').length < 3 && sm[2].trim() && !/,/.test(sm[2])) { const r = parseLine(l, g); if (r?.def) { pushMove(p, r, scheme, g); continue; } }
    if (sm) {
      scheme = sm[1].replace(/\s/g, '');
      const restTxt = l.slice(l.length - sm[2].length);
      if (!sm[2].trim()) continue;
      // "21-15-9 Thruster, Pull-up" 한 줄에 같이
      for (const part of restTxt.split(/,|\s\+\s|\band\b|그리고|\s\/\s/)) {
        const r = parseLine(part, g);
        if (r?.def) pushMove(p, r, scheme, g);
      }
      continue;
    }
    // ♀ 65 lb / ♂ 95 lb 처럼 따로 적힌 무게 줄
    const gm = l.match(/^\s*(♀|♂|w|m|f|여자?|남자?|women|men|female|male)\s*[:.)]?\s*(\d+(?:\.\d+)?(?:\s*,\s*\d+(?:\.\d+)?)*)\s*-?\s*(lbs?|#|kg)?/i);
    if (gm && !findMoveIn(l.slice(gm[0].length).replace(/barbell|dumbbell|kettlebell|ball|바벨|덤벨|케틀벨/gi, ''))) {
      const isF = /♀|^w|^f|여|women|female/i.test(gm[1].trim());
      const vals = gm[2].split(',').map((x) => x.trim());
      if (isF) wF = vals; else wM = vals;
      if (/kg/i.test(gm[3] || '')) wKg = true;
      continue;
    }
    if (HEADER.test(low) && !findMoveIn(l.replace(HEADER, ''))) continue;
    if (/^(?:score|tie\s*-?break|tb|기록|점수|타이브레이크|event|이벤트|heat|lane)\b/i.test(low)) continue;
    // "A : (15/10)kg", "B : -/-" 같은 그룹별 무게 줄은 건너뜀
    if (/^\s*[a-z가-힣]{1,2}\s*:/i.test(l) && !findMoveIn(l)) continue;
    // 무게만 적힌 줄 "(50lb / 35lb)" 은 바로 앞 동작의 무게로
    if (!findMoveIn(l)) {
      const wt = takeWeight(l);
      const lastMv = p.moves[p.moves.length - 1];
      if (wt.w && !/[a-z가-힣]{3,}/i.test(wt.rest.replace(/lbs?|kg|inch|in\b/gi, ''))) {
        if (lastMv && lastMv.kind === 'w' && !lastMv.kg) { const x = weightFor(wt.w, g, smallKey(lastMv.key)); lastMv.kg = x.v || undefined; if (x.conv) p.converted = true; }
        continue;
      }
    }
    // 라운드 줄 "5 Rounds For Time", "AMRAP 12", "TC 10" 등은 동작이 없으면 건너뜀
    if (/round|rft|라운드|amrap|emom|암랩|엠옴|time cap|\bcap\b|캡|tabata|타바타|every|마다|death by/i.test(low) && !findMoveIn(l.replace(/rounds?|rft|amrap|emom|every|death by|for time|cap/gi, ''))) continue;
    const r = parseLine(l, g);
    if (!r) continue;
    if (!r.def) {
      // 숫자는 있는데 모르는 동작 → 직접 추가 동작으로
      const nm = r.raw.replace(/^\d+(?:\.\d+)?(?:\s*[-/]\s*\d+)*\s*(cal|m|reps?|회|x)?\s*/i, '').replace(/\(?\s*@?\s*\d+(?:\.\d+)?\s*\/\s*\d+(?:\.\d+)?\s*(lbs?|#|kg)?\s*\)?/i, '').trim();
      if (!nm || nm.length > 40 || /^[\d\s:'"./-]+$/.test(nm)) continue;
      if (/^(min(?:ute)?|분|sec|초|rest|휴식|round|라운드|max|team|partner)/i.test(nm)) continue;
      if (!/^[a-z가-힣]/i.test(nm) || nm.replace(/[^a-z가-힣]/gi, '').length < 2) continue;
      p.unknown.push(nm);
      const amt = (g === 'f' ? r.amtF : r.amtM) || scheme;
      p.moves.push({ key: 'custom-' + nm, name: nm, kind: 'r', amount: amt || '' });
      continue;
    }
    pushMove(p, r, scheme, g);
  }

  // 따로 적힌 ♀/♂ 무게를 무게가 비어 있는 바벨 동작에 넣는다
  const extra = g === 'f' ? (wF.length ? wF : wM) : (wM.length ? wM : wF);
  if (extra.length) {
    pendW = { m: extra.join(','), f: extra.join(','), kg: wKg };
    for (const mv of p.moves) if (mv.kind === 'w' && !mv.kg) { const r = weightFor(pendW, g, smallKey(mv.key)); mv.kg = r.v || undefined; if (r.conv) p.converted = true; }
  }

  // 이름: 맨 위 줄이 짧은 제목이면 이름으로
  if (bench && p.moves.length === 0) {
    p.bench = bench; p.name = bench.name; p.format = bench.format; p.sets = bench.sets || 1;
    p.moves = benchMoves(bench, g);
  } else if (bench) p.name = bench.name;
  else {
    const t = text.split(/\r?\n/).map((l) => l.trim()).find(Boolean) || '';
    const tt = t.replace(/^["'“]|["'”:]$/g, '').trim();
    if (tt && tt.length <= 24 && !/\d{2,}/.test(tt) && !findMoveIn(tt) && !HEADER.test(tt) && !/round|\brft\b|\brds?\b|amrap|emom|tabata|for time|라운드|암랩|엠옴|포타임|타바타|warm|웜업|워밍업|strength|근력|\bmin\b|분/i.test(tt)) p.name = tt;
    if (/^"?\d{2}\.\d\b/.test(t)) p.name = t.match(/\d{2}\.\d/)![0]; // 오픈 와드 26.1
  }
  // 근력은 세트 수를 5-5-5-5-5 / 5x5에서
  if (p.format === '근력') {
    const m = body.match(/(\d+)\s*x\s*(\d+)/i);
    if (m) p.sets = Number(m[1]);
    else if (scheme) p.sets = scheme.split('-').length;
    else if (p.moves[0] && /^\d+(-\d+)+$/.test(p.moves[0].amount)) p.sets = p.moves[0].amount.split('-').length;
  }
  return p;
}

const SMALL = /kettlebell|dumbbell|wall-ball|devil|man-maker|turkish|goblet|swing|sandbag|d-ball/;
const smallKey = (k: string) => SMALL.test(k);

function pushMove(p: ParsedWod, r: Line, scheme: string, g: G) {
  const def = r.def!;
  let kg: string | undefined;
  if (r.w && def.kind === 'w') {
    const x = weightFor(r.w, g, smallKey(def.key));
    kg = x.v || undefined; if (x.conv) p.converted = true;
  }
  p.moves.push({ key: def.key, name: def.en, kind: def.kind, amount: r.amount || scheme || '', kg });
}
