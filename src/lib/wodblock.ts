// 공유 카드에 와드 내용(동작 줄)을 빠짐없이 넣기 위한 도구.
// 줄이 길면 단어 단위로 접고, 칸에 다 안 들어가면 글씨를 줄이고, 그래도 안 되면 두 칸으로 나눈다. (2026-12-04 Jay: 와드가 잘리거나 안 나옴)
import type { Workout } from './db';
import { moveText } from './util';

/** 카드에 넣을 와드 줄: 라운드 수 + 동작 전부 */
export function wodLines(w: Workout): string[] {
  const out: string[] = [];
  if (w.sport === 'crossfit' && w.sets && w.sets > 1) out.push(`${w.sets} ${w.format === '근력' ? 'SETS' : 'ROUNDS'}`);
  out.push(...w.moves.map(moveText));
  return out;
}

/** 한 줄을 maxW 안에 들어가게 단어 단위로 접음 (단어 하나가 너무 길면 글자 단위로) */
export function wrapLine(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/(\s+)/).filter((x) => x !== '');
  const rows: string[] = [];
  let cur = '';
  const push = () => { if (cur.trim()) rows.push(cur.trim()); cur = ''; };
  for (const wd of words) {
    const next = cur + wd;
    if (ctx.measureText(next.trim()).width <= maxW) { cur = next; continue; }
    if (/^\s+$/.test(wd)) { push(); continue; }
    push();
    if (ctx.measureText(wd).width <= maxW) { cur = wd; continue; }
    let piece = '';
    for (const ch of wd) { if (ctx.measureText(piece + ch).width > maxW && piece) { rows.push(piece); piece = ch; } else piece += ch; }
    cur = piece;
  }
  push();
  return rows.length ? rows : [''];
}

export interface Block { px: number; lh: number; cols: 1 | 2; colW: number; gap: number; rows: string[]; perCol: number; h: number; w: number; font: (px: number) => string }

/**
 * lines를 maxW × maxH 칸에 다 들어가게 배치.
 * start에서 min까지 줄이고, 그래도 넘치면 두 칸으로, 그래도 넘치면 min 아래로 더 줄임 (절대 잘리지 않게).
 */
/** 정해진 글씨 크기·칸 수로 배치만 계산 */
export function layoutBlock(ctx: CanvasRenderingContext2D, lines: string[], font: (px: number) => string, maxW: number, px: number, cols: 1 | 2, lhRatio = 1.45): Block {
  const gap = Math.round(maxW * 0.05);
  ctx.font = font(px);
  const colW = cols === 1 ? maxW : (maxW - gap) / 2;
  const rows = lines.flatMap((l) => wrapLine(ctx, l, colW));
  const perCol = cols === 1 ? rows.length : Math.ceil(rows.length / 2);
  const lh = px * lhRatio;
  const h = perCol ? (perCol - 1) * lh + px * 0.8 : 0;
  const w = cols === 2 ? maxW : Math.max(0, ...rows.map((r) => ctx.measureText(r).width));
  return { px, lh, cols, colW, gap, rows, perCol, h, w, font };
}

/** 가장 작게 허용하는 크기(min)로 그릴 때 필요한 높이 (두 칸이 되면 두 칸 기준) */
export function minHeight(ctx: CanvasRenderingContext2D, lines: string[], font: (px: number) => string, maxW: number, min: number, lhRatio = 1.45, allowCols = true): number {
  if (!lines.length) return 0;
  const one = layoutBlock(ctx, lines, font, maxW, min, 1, lhRatio).h;
  return allowCols && lines.length > 3 ? Math.min(one, layoutBlock(ctx, lines, font, maxW, min, 2, lhRatio).h) : one;
}

export function fitBlock(ctx: CanvasRenderingContext2D, lines: string[], font: (px: number) => string, maxW: number, maxH: number, start: number, min: number, lhRatio = 1.45, allowCols = true): Block {
  const make = (px: number, cols: 1 | 2) => layoutBlock(ctx, lines, font, maxW, px, cols, lhRatio);
  if (!lines.length) return make(min, 1);
  const steps = (from: number) => { const out: number[] = []; const step = Math.max(1, from / 40); for (let px = from; px > min; px -= step) out.push(px); out.push(min); return out; };
  for (const px of steps(start)) { const b = make(px, 1); if (b.h <= maxH) return b; }
  if (allowCols && lines.length > 3) {
    for (const px of steps(Math.max(min, start * 0.85))) { const b = make(px, 2); if (b.h <= maxH) return b; }
  }
  // 그래도 넘치면 더 작게 (아주 긴 와드). 잘리는 것보다 작은 게 낫다
  const cols: 1 | 2 = allowCols && lines.length > 3 ? 2 : 1;
  for (let px = min; px > 8; px -= 1) { const b = make(px, cols); if (b.h <= maxH) return b; }
  return make(8, cols);
}

/** 블록을 그림. y는 블록 맨 위. 첫 줄 글자 윗부분이 y에 닿음 */
export function drawBlock(ctx: CanvasRenderingContext2D, b: Block, x: number, y: number, align: CanvasTextAlign) {
  ctx.font = b.font(b.px);
  const prev = ctx.textAlign;
  ctx.textAlign = align;
  for (let c = 0; c < b.cols; c++) {
    const rows = b.rows.slice(c * b.perCol, (c + 1) * b.perCol);
    let cx = x;
    if (b.cols === 2) {
      if (align === 'left' || align === 'start') cx = x + c * (b.colW + b.gap);
      else if (align === 'right' || align === 'end') cx = x - (1 - c) * (b.colW + b.gap);
      else { ctx.textAlign = 'left'; cx = x - b.w / 2 + c * (b.colW + b.gap); }
    }
    rows.forEach((r, i) => ctx.fillText(r, cx, y + b.px * 0.8 + i * b.lh));
  }
  ctx.textAlign = prev;
}

/** 큰 글씨 한 줄을 maxW에 맞춤: start부터 줄이고, min에서도 넘치면 폭에 맞게 비율로 줄임 (안 잘리게) */
export function fitOne(ctx: CanvasRenderingContext2D, text: string, font: (px: number) => string, maxW: number, start: number, min: number): number {
  let px = Math.round(start);
  while (px > min) { ctx.font = font(px); if (ctx.measureText(text).width <= maxW) return px; px -= 6; }
  ctx.font = font(min);
  const tw = ctx.measureText(text).width;
  return tw > maxW ? Math.max(10, Math.floor(min * maxW / tw)) : min;
}
