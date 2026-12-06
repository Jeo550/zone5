// PHOTO 모드: 사진을 꽉 채우고 그 위에 와드 기록 숫자를 흰 굵은 이탤릭으로 얹는 공유 카드.
// 레이아웃 프리셋 10개로 숫자 위치만 바꾼다. Z5 로고는 어떤 레이아웃에서도 항상 들어감 (2026-12-01 Jay).
import type { Workout } from '../lib/db';
import { displayResult, moveName, wodName } from '../lib/util';
import { drawBlock, fitBlock, minHeight, wodLines } from '../lib/wodblock';

const W = 1080;
const OFF = '#E6E4E0';
const BURGUNDY = '#7A1F2B';
const BURG_TEXT = '#B8394A';

export interface Stat { l: string; v: string; u?: string }
export interface OverlayLook { H: number; zoom: number; ox: number; oy: number; tone: number; ts: number }

export const PRESET_COUNT = 10;
// 프리셋 버튼에 그리는 작은 그림 (30x37 안의 네모들)
export const PRESET_ICONS: [number, number, number, number, string?][][] = [
  [[5, 22, 11, 4], [5, 28, 16, 4]],
  [[5, 5, 16, 4], [5, 11, 9, 4]],
  [[4, 28, 22, 4]],
  [[5, 5, 20, 4], [10, 16, 10, 5], [5, 28, 20, 4]],
  [[6, 18, 6, 14]],
  [[18, 5, 6, 12]],
  [[12, 12, 6, 12]],
  [[12, 22, 6, 10]],
  [[6, 5, 6, 27]],
  [[1, 26, 28, 9, BURG_TEXT]]
];

const hasHangul = (s: string) => /[가-힣ㄱ-ㅎ]/.test(s);
const num = (s: string) => /^\d+(\.\d+)?$/.test(s.trim());

/** 기록에서 카드에 얹을 숫자 3개를 고름: 기록 → 무게 동작 → 횟수·시간·세트·날짜 순 */
export function statsOf(w: Workout): Stat[] {
  const out: Stat[] = [];
  const r = (w.result || '').trim();
  if (r) {
    if (w.format === '근력') out.push(num(r) ? { l: w.rm ? `${w.rm}RM` : 'WEIGHT', v: r, u: 'lb' } : { l: 'WEIGHT', v: displayResult(w.format, r) });
    else if (w.format === 'AMRAP') out.push({ l: 'ROUNDS', v: r });
    else if (w.format === 'EMOM') out.push({ l: 'ROUNDS', v: r });
    else if (w.format === 'Tabata') out.push({ l: 'SCORE', v: r });
    else if (w.capped) out.push({ l: 'REPS', v: r });
    else out.push({ l: w.format === 'For Time' || w.sport === 'hyrox' ? 'TIME' : 'RESULT', v: r });
  }
  const label = (mv: Workout['moves'][number]) => moveName(mv).toUpperCase();
  // 근력은 기록 무게와 같은 동작 무게를 또 넣지 않음
  for (const mv of w.moves) if (mv.kg && num(mv.kg) && out.length < 3 && !(w.format === '근력' && mv.kg.trim() === r)) out.push({ l: label(mv), v: mv.kg, u: 'lb' });
  for (const mv of w.moves) {
    if (out.length >= 3) break;
    if (mv.kg || !mv.amount || mv.amount.length > 9 || out.some((s) => s.l === label(mv))) continue;
    const u = mv.kind === 'd' ? 'm' : mv.kind === 'c' ? 'cal' : num(mv.amount) ? 'reps' : undefined;
    out.push({ l: label(mv), v: mv.amount, u });
  }
  if (out.length < 3 && w.capMin) out.push({ l: w.format === 'AMRAP' ? 'AMRAP' : 'CAP', v: String(w.capMin), u: 'min' });
  if (out.length < 3 && w.sets && w.sets > 1) out.push({ l: w.format === '근력' ? 'SETS' : 'ROUNDS', v: String(w.sets) });
  if (out.length < 3 && w.durationMin) out.push({ l: 'DURATION', v: String(w.durationMin), u: 'min' });
  if (out.length < 3) out.push({ l: 'DATE', v: w.date.slice(5).replace('-', '.') });
  if (!out.length) out.push({ l: 'WOD', v: w.format.toUpperCase() });
  while (out.length < 3) out.push({ l: 'DATE', v: w.date.slice(2).replace(/-/g, '.') });
  return out.slice(0, 3);
}

function place(src: { width: number; height: number }, H: number, zoom: number, ox: number, oy: number) {
  const s = Math.max(W / src.width, H / src.height) * zoom;
  const dw = src.width * s, dh = src.height * s;
  const mx = (dw - W) / 2, my = (dh - H) / 2;
  const cx = Math.max(-mx, Math.min(mx, ox)), cy = Math.max(-my, Math.min(my, oy));
  return { dw, dh, x: (W - dw) / 2 + cx, y: (H - dh) / 2 + cy };
}

type Size = 'n' | 'big' | 'mini';
type Align = 'left' | 'right' | 'center';

export async function drawOverlay(canvas: HTMLCanvasElement, w: Workout, src: HTMLCanvasElement | null, look: OverlayLook, preset: number, hr?: Stat[]) {
  const base = statsOf(w);
  // 워치 심박을 고르면 기록 다음 칸들을 심박으로 바꿈 (최대 3칸)
  const allStats = hr?.length ? [base[0], ...hr].slice(0, 3) : base;
  let stats = allStats;
  const name = wodName(w).toUpperCase();
  const tag0 = w.sport === 'crossfit' ? (w.format === '근력' ? (w.rm ? `${w.rm}RM` : '') : w.rx ? 'RX' : 'SCALED') : '';
  const tag = tag0 && !name.includes(tag0) ? tag0 : '';
  const best = w.pr || !!w.best?.length;
  const txt = [name, tag, 'NEW BEST Z5', ...stats.flatMap((s) => [s.l, s.v, s.u || ''])].join('');
  await Promise.all(['italic 900 100px Archivo', '800 40px Archivo', '900 100px "Noto Sans KR"'].map((f) => document.fonts.load(f, txt).catch(() => null)));

  const { H } = look;
  const ctx = canvas.getContext('2d')!;
  canvas.width = W; canvas.height = H;
  const U = W / 100; // 카드 폭의 1%
  const k = look.ts;
  const P = 7 * U; // 바깥 여백

  // 배경: 사진 또는 버건디가 살짝 도는 블랙
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (src) {
    const p = place(src, H, look.zoom, look.ox, look.oy);
    ctx.drawImage(src, p.x, p.y, p.dw, p.dh);
  } else {
    const g = ctx.createRadialGradient(W * 0.85, H * 0.1, 0, W * 0.85, H * 0.1, H * 0.9);
    g.addColorStop(0, '#2a0b10'); g.addColorStop(1, '#000');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // 숫자가 잘 보이게 위·아래를 살짝 눌러 줌 + 사용자가 고른 만큼 전체를 어둡게
  const top = ctx.createLinearGradient(0, 0, 0, H * 0.3);
  top.addColorStop(0, 'rgba(0,0,0,0.45)'); top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, H * 0.3);
  const bot = ctx.createLinearGradient(0, H * 0.5, 0, H);
  bot.addColorStop(0, 'rgba(0,0,0,0)'); bot.addColorStop(1, 'rgba(0,0,0,0.6)');
  ctx.fillStyle = bot; ctx.fillRect(0, H * 0.5, W, H * 0.5);
  if (look.tone > 0) { ctx.fillStyle = `rgba(0,0,0,${look.tone})`; ctx.fillRect(0, 0, W, H); }

  ctx.textBaseline = 'alphabetic';
  const shadow = (on: boolean) => { ctx.shadowColor = on ? 'rgba(0,0,0,0.45)' : 'transparent'; ctx.shadowBlur = on ? 20 : 0; };
  shadow(true);
  const spacing = (px: number) => { (ctx as unknown as { letterSpacing: string }).letterSpacing = `${Math.round(px)}px`; };
  const big = (px: number, s: string) => (hasHangul(s) ? `900 ${Math.round(px)}px "Noto Sans KR"` : `italic 900 ${Math.round(px)}px Archivo, "Noto Sans KR"`);

  // 숫자 한 묶음(라벨 + 값 + 단위)의 크기
  const VAL: Record<Size, number> = { n: 11, big: 21, mini: 7.4 };
  const LAB = 3.2 * U * Math.max(0.85, k), GAP = 1.6 * U;
  const statBox = (s: Stat, size: Size, maxW: number) => {
    let vp = VAL[size] * U * k;
    const up = 4.4 * U * k;
    const width = () => {
      ctx.font = big(vp, s.v); const vw = ctx.measureText(s.v).width;
      ctx.font = big(up, s.u || ''); const uw = s.u ? ctx.measureText(s.u).width + U : 0;
      return vw + uw;
    };
    while (vp > 4 * U && width() > maxW) vp -= U * 0.5;
    return { vp, up, w: width(), h: LAB + GAP + vp * 0.74 };
  };
  /** 묶음을 위쪽 y 기준으로 그림. 그린 높이를 돌려줌 */
  const drawStat = (s: Stat, size: Size, x: number, y: number, align: Align, maxW = W - 2 * P) => {
    const b = statBox(s, size, maxW);
    const left = align === 'left' ? x : align === 'right' ? x - b.w : x - b.w / 2;
    ctx.fillStyle = OFF; ctx.textAlign = 'left';
    ctx.font = `800 ${Math.round(LAB)}px Archivo, "Noto Sans KR"`; spacing(0.25 * U);
    const lw = ctx.measureText(s.l).width;
    const lx = align === 'left' ? left : align === 'right' ? x - lw : x - lw / 2;
    ctx.globalAlpha = 0.92; ctx.fillText(s.l, lx, y + LAB * 0.78); ctx.globalAlpha = 1; spacing(0);
    const by = y + LAB + GAP + b.vp * 0.74;
    ctx.font = big(b.vp, s.v); ctx.fillText(s.v, left, by);
    if (s.u) { const vw = ctx.measureText(s.v).width; ctx.font = big(b.up, s.u); ctx.fillText(s.u, left + vw + U, by); }
    return b.h;
  };
  const statH = (s: Stat, size: Size, maxW = W - 2 * P) => statBox(s, size, maxW).h;

  // WOD 이름 + RX 표시, 기록 갱신이면 NEW BEST
  const NP = 5 * U * k, BADGE = 6 * U * Math.max(0.85, k);
  const headH = () => (best ? BADGE + 2 * U : 0) + NP * 0.8;
  const drawHead = (x: number, y: number, align: Align, maxW = W - 2 * P) => {
    let cy = y;
    ctx.textAlign = 'left';
    if (best) {
      ctx.font = `italic 900 ${Math.round(BADGE * 0.56)}px Archivo`; spacing(0.2 * U);
      const bw = ctx.measureText('NEW BEST').width + 4 * U;
      const bx = align === 'left' ? x : align === 'right' ? x - bw : x - bw / 2;
      shadow(false); ctx.fillStyle = BURGUNDY; ctx.fillRect(bx, cy, bw, BADGE);
      ctx.fillStyle = OFF; ctx.fillText('NEW BEST', bx + 2 * U, cy + BADGE * 0.72); spacing(0); shadow(true);
      cy += BADGE + 2 * U;
    }
    // 긴 이름은 먼저 글씨를 줄이고, 그래도 넘치면 그때 줄임표
    let np = NP; ctx.font = big(np, name);
    while (np > 2.6 * U && ctx.measureText(name).width > maxW - 16 * U) { np -= 0.2 * U; ctx.font = big(np, name); }
    let nm = name; while (nm.length > 4 && ctx.measureText(nm).width > maxW - 16 * U) nm = nm.slice(0, -1);
    if (nm !== name) nm = nm.trimEnd() + '…';
    const nw = ctx.measureText(nm).width;
    ctx.font = `800 ${Math.round(3 * U * k)}px Archivo`; spacing(0.2 * U);
    const tw = tag ? ctx.measureText(tag).width + 2.8 * U : 0;
    const total = nw + (tag ? 2 * U + tw : 0);
    const left = align === 'left' ? x : align === 'right' ? x - total : x - total / 2;
    const base = cy + NP * 0.8;
    ctx.fillStyle = OFF; spacing(0); ctx.font = big(np, nm); ctx.fillText(nm, left, base);
    if (tag) {
      const tx = left + nw + 2 * U, th = 4.6 * U * k;
      ctx.lineWidth = Math.max(3, 0.35 * U); ctx.strokeStyle = OFF; shadow(false);
      ctx.strokeRect(tx, base - th * 0.86, tw, th);
      ctx.font = `800 ${Math.round(3 * U * k)}px Archivo`; spacing(0.2 * U);
      ctx.fillText(tag, tx + 1.4 * U, base - th * 0.86 + th * 0.72); spacing(0); shadow(true);
    }
    return headH();
  };

  // Z5 로고 (5만 버건디), 필요하면 세로로
  const LG = 7 * U;
  const logo = (x: number, y: number, align: Align = 'left', vertical = false, size = LG) => {
    ctx.font = `italic 900 ${Math.round(size)}px Archivo`; ctx.textAlign = 'left';
    const zw = ctx.measureText('Z').width, fw = ctx.measureText('5').width, tw = zw + fw;
    ctx.save();
    if (vertical) { ctx.translate(x, y); ctx.rotate(Math.PI / 2); x = 0; y = 0; }
    const left = align === 'left' ? x : align === 'right' ? x - tw : x - tw / 2;
    ctx.fillStyle = OFF; ctx.fillText('Z', left, y + size * 0.74);
    ctx.fillStyle = BURG_TEXT; ctx.fillText('5', left + zw, y + size * 0.74);
    ctx.restore();
    return tw;
  };

  const GS = 5.5 * U; // 묶음 사이 간격
  const colH = (sizes: Size[]) => headH() + GS + stats.reduce((a, s, i) => a + statH(s, sizes[i] || 'n') + (i ? GS : 0), 0);
  const column = (x: number, y: number, align: Align, sizes: Size[] = ['n', 'n', 'n']) => {
    let cy = y + drawHead(x, y, align) + GS;
    stats.forEach((s, i) => { cy += drawStat(s, sizes[i] || 'n', x, cy, align) + GS; });
  };
  const L = P, R = W - P, T = P, B = H - P;

  // 와드 내용 (동작 전부): 남는 칸에 다 들어가게 접고 줄임. 2026-12-04 Jay: 와드가 제일 중요
  const lines = wodLines(w);
  const WF = (px: number) => `700 ${Math.round(px)}px Archivo, "Noto Sans KR"`;
  const W0 = 3.5 * U * Math.max(0.8, k), WMIN = 2.4 * U, WG = 4 * U;
  const wodFit = (maxW: number, room: number) => fitBlock(ctx, lines, WF, maxW, Math.max(0, room), W0, WMIN, 1.4);
  const wodShort = (maxW: number, room: number) => Math.max(0, minHeight(ctx, lines, WF, maxW, WMIN, 1.4) - room);
  /** 칸(top~bottom)에 와드를 그림. anchor가 'bottom'이면 아래에 붙임 */
  const wod = (x: number, top: number, bottom: number, align: Align, maxW = W - 2 * P, anchor: 'top' | 'bottom' = 'bottom') => {
    if (!lines.length) return;
    const b = wodFit(maxW, bottom - top);
    shadow(true); ctx.fillStyle = OFF; ctx.globalAlpha = 0.95;
    drawBlock(ctx, b, x, anchor === 'top' ? top : bottom - b.h, align);
    ctx.globalAlpha = 1; ctx.textAlign = 'left';
  };
  const logoBottom = T + LG * 0.74 + 4 * U;
  const minis: Size[] = ['mini', 'mini', 'mini'];
  // 와드가 길어 칸이 모자라면 숫자를 작은 크기로
  // 그래도 모자라면 뒤쪽 숫자(무게·횟수)를 빼서 와드 자리를 만듦 (기록 숫자는 항상 남김)
  const pick = (sizes: Size[], room: (sz: Size[]) => number, maxW = W - 2 * P): Size[] => {
    if (!lines.length || wodShort(maxW, room(sizes)) <= 0) return sizes;
    for (const n of [3, 2, 1]) { stats = allStats.slice(0, n); if (wodShort(maxW, room(minis)) <= 0) return minis; }
    return minis;
  };

  switch (preset) {
    case 1: { // 좌상단 쌓기, 아래 가운데 로고
      const sz = pick(['n', 'n', 'n'], (z) => B - LG - 3 * U - (T + colH(z) + WG));
      column(L, T, 'left', sz);
      wod(L, T + colH(sz) + WG, B - LG - 3 * U, 'left', W - 2 * P, 'top');
      logo(W / 2, B - LG * 0.74, 'center');
      break;
    }
    case 2: { // 아래 가로 한 줄
      const cw = (W - 2 * P - 8 * U) / 3;
      const rowH = Math.max(...stats.map((s) => statH(s, 'mini', cw)));
      const y = B - rowH;
      stats.forEach((s, i) => drawStat(s, 'mini', i === 0 ? L : i === 1 ? W / 2 : R, y, i === 0 ? 'left' : i === 1 ? 'center' : 'right', cw));
      const hy = y - 5 * U - headH();
      drawHead(L, hy, 'left');
      logo(R, hy + headH() - LG * 0.74, 'right');
      wod(L, T, hy - WG, 'left');
      break;
    }
    case 3: { // 위 양쪽 + 아래 하나, 세로 로고
      drawStat(stats[0], 'mini', L, T, 'left', W / 2 - P);
      drawStat(stats[2], 'mini', R, T, 'right', W / 2 - P);
      const topH = Math.max(statH(stats[0], 'mini', W / 2 - P), statH(stats[2], 'mini', W / 2 - P));
      const h1 = statH(stats[1], 'mini');
      drawStat(stats[1], 'mini', L, B - h1, 'left');
      const hy = B - h1 - 4 * U - headH();
      drawHead(L, hy, 'left');
      ctx.font = `italic 900 ${Math.round(8 * U)}px Archivo`;
      const lw = ctx.measureText('Z5').width;
      logo(R, B - lw, 'left', true, 8 * U);
      wod(L, T + topH + WG, hy - WG, 'left', W - 2 * P - 12 * U);
      break;
    }
    case 4: { // 큰 숫자 하나 + 작은 둘, 좌상단 로고
      logo(L, T);
      const cw = (W - 2 * P) / 2 - 4 * U;
      const rowH = Math.max(statH(stats[1], 'mini', cw), statH(stats[2], 'mini', cw));
      const y2 = B - rowH;
      drawStat(stats[1], 'mini', L, y2, 'left', cw);
      drawStat(stats[2], 'mini', L + cw + 8 * U, y2, 'left', cw);
      const s0: Size = lines.length && wodShort(W - 2 * P, y2 - 4 * U - statH(stats[0], 'big') - 3 * U - headH() - WG - logoBottom) > 0 ? 'n' : 'big';
      const y1 = y2 - 4 * U - statH(stats[0], s0);
      drawStat(stats[0], s0, L, y1, 'left');
      const hy = y1 - 3 * U - headH();
      drawHead(L, hy, 'left');
      wod(L, logoBottom, hy - WG, 'left');
      break;
    }
    case 5: { // 우상단 쌓기, 좌하단 로고
      const sz = pick(['n', 'n', 'n'], (z) => B - LG - 3 * U - (T + colH(z) + WG));
      column(R, T, 'right', sz);
      wod(R, T + colH(sz) + WG, B - LG - 3 * U, 'right', W - 2 * P, 'top');
      logo(L, B - LG * 0.74);
      break;
    }
    case 6: { // 가운데 (숫자 묶음 + 와드를 한 덩어리로 가운데)
      const avail = B - LG - 3 * U - T;
      const sz = pick(['n', 'n', 'n'], (z) => avail - colH(z) - WG);
      const b = lines.length ? wodFit(W - 2 * P, avail - colH(sz) - WG) : null;
      const total = colH(sz) + (b ? WG + b.h : 0);
      const y0 = Math.max(T, T + (avail - total) / 2);
      column(W / 2, y0, 'center', sz);
      if (b) wod(W / 2, y0 + colH(sz) + WG, y0 + colH(sz) + WG + b.h, 'center', W - 2 * P, 'top');
      logo(W / 2, B - LG * 0.74, 'center');
      break;
    }
    case 7: { // 아래 가운데 큰 숫자 하나
      logo(L, T);
      const s0: Size = lines.length && wodShort(W - 2 * P, B - statH(stats[0], 'big') - 3 * U - headH() - WG - logoBottom) > 0 ? 'n' : 'big';
      const h = statH(stats[0], s0);
      drawStat(stats[0], s0, W / 2, B - h, 'center');
      const hy = B - h - 3 * U - headH();
      drawHead(W / 2, hy, 'center');
      wod(W / 2, logoBottom, hy - WG, 'center');
      break;
    }
    case 8: { // 왼쪽 세로 큰 숫자
      logo(R, T, 'right');
      const s = stats[0];
      const vp = Math.min(21 * U * k * (lines.length ? 0.8 : 1), (H - 2 * P) / Math.max(2, s.v.length * 0.62 + (s.u ? 1.2 : 0)));
      ctx.save(); ctx.translate(L + vp * 0.74, B); ctx.rotate(-Math.PI / 2);
      ctx.font = big(vp, s.v); ctx.fillStyle = OFF; ctx.textAlign = 'left'; ctx.fillText(s.v, 0, 0);
      if (s.u) { const vw = ctx.measureText(s.v).width; ctx.font = big(4.4 * U * k, s.u); ctx.fillText(s.u, vw + U, 0); }
      ctx.restore();
      const rx = R, cw = W - 2 * P - vp - 8 * U;
      const h2 = statH(stats[2], 'mini', cw), h1 = statH(stats[1], 'mini', cw);
      drawStat(stats[2], 'mini', rx, B - h2, 'right', cw);
      drawStat(stats[1], 'mini', rx, B - h2 - GS - h1, 'right', cw);
      const hy = B - h2 - GS - h1 - GS - headH();
      drawHead(rx, hy, 'right', cw);
      wod(rx, logoBottom, hy - WG, 'right', cw);
      break;
    }
    case 9: { // 아래 버건디 띠
      logo(L, T);
      const cw = (W - 2 * P - 8 * U) / 3;
      const rowH = Math.max(...stats.map((s) => statH(s, 'mini', cw)));
      const bandH = 5 * U + NP * 0.8 + 4 * U + rowH + 5 * U;
      shadow(false); ctx.fillStyle = BURGUNDY; ctx.fillRect(0, H - bandH, W, bandH);
      const y = H - bandH + 5 * U;
      let np9 = NP; ctx.font = big(np9, name); ctx.fillStyle = OFF; ctx.textAlign = 'left';
      while (np9 > 2.6 * U && ctx.measureText(name).width > W - 2 * P - 30 * U) { np9 -= 0.2 * U; ctx.font = big(np9, name); }
      let nm = name; while (nm.length > 4 && ctx.measureText(nm).width > W - 2 * P - 30 * U) nm = nm.slice(0, -1);
      ctx.fillText(nm === name ? nm : nm.trimEnd() + '…', L, y + NP * 0.8);
      const right = [tag, best ? 'NEW BEST' : ''].filter(Boolean).join('  ·  ');
      if (right) { ctx.font = `italic 900 ${Math.round(3.6 * U * k)}px Archivo`; ctx.textAlign = 'right'; ctx.fillText(right, R, y + NP * 0.8); ctx.textAlign = 'left'; }
      const ry = y + NP * 0.8 + 4 * U;
      stats.forEach((s, i) => drawStat(s, 'mini', i === 0 ? L : i === 1 ? W / 2 : R, ry, i === 0 ? 'left' : i === 1 ? 'center' : 'right', cw));
      wod(L, logoBottom, H - bandH - WG, 'left');
      break;
    }
    default: { // 0: 좌하단 쌓기, 좌상단 로고
      logo(L, T);
      const sz = pick(['n', 'n', 'n'], (z) => B - colH(z) - WG - logoBottom);
      column(L, B - colH(sz), 'left', sz);
      wod(L, logoBottom, B - colH(sz) - WG, 'left');
    }
  }
  shadow(false);
}
