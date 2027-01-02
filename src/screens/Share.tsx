import { FEATURES } from '../lib/features';
import { levels } from '../lib/level';
import { useEffect, useMemo, useRef, useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession, go } from '../App';
import { artWidth, drawArt, WORD } from '../lib/logo';
import { drawOverlay, PRESET_COUNT, PRESET_ICONS } from './overlay';
import { drawBlock, fitBlock, fitOne, minHeight, wodLines, wrapLine, type Block } from '../lib/wodblock';
import { canMakeVideo, MAX_SEC, makeVideo, openClip, type Clip, type VideoError } from '../lib/video';
import { compareText, displayResult, labelDate, moveName, wodName, moveText, musclesOf, sameWod, streak } from '../lib/util';

const W = 1080;
const OFF = '#EDEBE7';
const BURGUNDY = '#7A1F2B';
const LOGO_H = 0.68; // 로고 글자 높이 (크기 값 대비)
const BURG_TEXT = '#B8394A'; // 글씨로 쓸 땐 어두운 사진에서도 보이게 조금 밝게
const INK = '#0B0B0B';
const hasHangul = (s: string) => /[가-힣ㄱ-ㅎ]/.test(s);
const fontFor = (s: string, px: number) => (hasHangul(s) ? `900 ${px}px "Noto Sans KR"` : `400 ${px}px Anton, "Noto Sans KR"`);

type Opt = 'pr' | 'level' | 'moves' | 'muscles' | 'streak' | 'date' | 'logo';
const OPTS: { k: Opt; label: string }[] = [
  { k: 'pr', label: 'PR 표시' }, { k: 'moves', label: '동작·무게' }, { k: 'muscles', label: '쓴 근육' },
  ...(FEATURES.levels ? [{ k: 'level' as Opt, label: '레벨' }] : []), { k: 'streak', label: '연속 기록' }, { k: 'date', label: '날짜' }, { k: 'logo', label: 'ZONE5 로고' }
];

type Tpl = 'bottom' | 'center' | 'split' | 'band' | 'poster' | 'minimal' | 'receipt' | 'stamp' | 'vertical' | 'frame' | 'splits';
const TPLS: { k: Tpl; label: string; hint: string }[] = [
  { k: 'bottom', label: 'Basic', hint: '아래에 WOD와 기록' },
  { k: 'poster', label: 'Poster', hint: '화면을 넘치는 거대한 숫자' },
  { k: 'receipt', label: 'Receipt', hint: '동작·무게를 줄마다, 맨 아래 합계' },
  // 하이록스 보류(2026-12-01)로 구간 그래프는 목록에서 뺌 → 일반 템플릿은 딱 10개 (그리는 코드는 남겨 둠)
  { k: 'minimal', label: 'Minimal', hint: '얇은 선과 작은 글씨' },
  { k: 'stamp', label: 'Stamp', hint: '둥근 도장 안에 기록' },
  { k: 'vertical', label: 'Vertical', hint: '기록을 세로로 길게' },
  { k: 'frame', label: 'Frame', hint: '테두리 안 잡지 표지처럼' },
  { k: 'center', label: 'Center', hint: '가운데 크게' },
  { k: 'split', label: 'Split', hint: '위에 이름, 아래에 기록' },
  { k: 'band', label: 'Band', hint: '아래 버건디 띠' }
];
// 로고·날짜를 템플릿이 직접 그리는 것들
const OWN_HEADER: Tpl[] = ['poster', 'minimal', 'receipt', 'frame', 'stamp'];
const hms = (sec: number) => { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), x = sec % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0'); };
const SG = (px: number, wt = 500) => `${wt} ${Math.round(px)}px "Space Grotesk", "Noto Sans KR"`;
interface Meta { level?: string; prev?: string; cmp?: string }
type Ratio = '9:16' | '4:5' | '1:1';
const RATIOS: { k: Ratio; label: string; h: number }[] = [
  { k: '9:16', label: 'Story 9:16', h: 1920 }, { k: '4:5', label: 'Feed 4:5', h: 1350 }, { k: '1:1', label: 'Square 1:1', h: 1080 }
];
type Color = 'white' | 'burgundy' | 'black';
const COLORS: { k: Color; label: string; sw: string }[] = [
  { k: 'white', label: '화이트', sw: OFF }, { k: 'burgundy', label: '버건디', sw: BURG_TEXT }, { k: 'black', label: '블랙', sw: INK }
];
// 글자색, 포인트색(PR·밴드·로고 5), 포인트 위 글자색
const PALETTE: Record<Color, { fg: string; accent: string; onAccent: string }> = {
  white: { fg: OFF, accent: BURGUNDY, onAccent: OFF },
  burgundy: { fg: BURG_TEXT, accent: OFF, onAccent: BURGUNDY },
  black: { fg: INK, accent: BURGUNDY, onAccent: OFF }
};
type Mode = 'overlay' | 'photo' | 'sticker';
const MODES: { k: Mode; label: string }[] = [{ k: 'overlay', label: 'Photo' }, { k: 'photo', label: 'Template' }, { k: 'sticker', label: 'Sticker' }];

const KEY = { tpl: 'zone5-share-tpl', ratio: 'zone5-share-ratio', color: 'zone5-share-color', mode: 'zone5-share-mode', preset: 'zone5-share-preset' };
function stored<T extends string>(key: string, ok: readonly T[], def: T): T {
  try { const v = localStorage.getItem(key) as T; return ok.includes(v) ? v : def; } catch { return def; }
}
function keep(key: string, v: string) { try { localStorage.setItem(key, v); } catch { /* ignore */ } }

interface Look { H: number; sticker: boolean; color: Color; zoom: number; ox: number; oy: number; tone: number; ts: number; live?: boolean } // live: 영상 위에 얹을 거라 배경을 비워 둠

/** 사진이 카드를 꽉 채우도록 크기를 잡고, 옮긴 만큼(ox, oy)을 넘치지 않게 제한 */
function place(src: { width: number; height: number }, H: number, zoom: number, ox: number, oy: number) {
  const s = Math.max(W / src.width, H / src.height) * zoom;
  const dw = src.width * s, dh = src.height * s;
  const mx = (dw - W) / 2, my = (dh - H) / 2;
  const cx = Math.max(-mx, Math.min(mx, ox)), cy = Math.max(-my, Math.min(my, oy));
  return { dw, dh, x: (W - dw) / 2 + cx, y: (H - dh) / 2 + cy, cx, cy };
}

// 큰 글씨 한 줄: 폭에 맞춰 줄이고, 최소 크기에서도 넘치면 더 줄임 (잘리지 않게)
function fit(ctx: CanvasRenderingContext2D, text: string, max: number, start: number, min: number): number {
  return fitOne(ctx, text, (px) => fontFor(text, px), max, start, min);
}

async function draw(canvas: HTMLCanvasElement, w: Workout, src: HTMLCanvasElement | null, o: Record<Opt, boolean>, st: number, tpl: Tpl, look: Look, meta: Meta = {}) {
  const level = meta.level || '';
  const txt = [w.name, w.format, w.result, w.date, 'ZONE5PR', '연속일 · lb', ...w.moves.map(moveText), musclesOf(w).join('')].join('').toUpperCase();
  await Promise.all(['400 100px Anton', '900 100px "Noto Sans KR"', '400 40px "Noto Sans KR"', '700 40px "Space Grotesk"'].map((f) => document.fonts.load(f, txt).catch(() => null)));
  const { H, sticker } = look;
  const { fg, accent, onAccent } = PALETTE[look.color];
  const light = look.color === 'black'; // 검은 글씨면 사진을 밝게 눌러 줌
  const shade = (a: number) => (light ? `rgba(255,255,255,${a * 0.85})` : `rgba(0,0,0,${a})`);
  const kb = Math.sqrt(H / 1920); // 비율이 작아지면 글씨·여백도 같이 줄임
  const k = kb * look.ts; // 사용자가 고른 글씨 크기
  const ks = Math.max(kb, 0.92) * look.ts; // 작은 글씨는 4:5·1:1에서도 너무 작아지지 않게
  const ctx = canvas.getContext('2d')!;
  canvas.width = W; canvas.height = H;
  ctx.clearRect(0, 0, W, H);

  if (!sticker) {
    if (!look.live) { ctx.fillStyle = light ? '#d9d6d1' : '#000'; ctx.fillRect(0, 0, W, H); }
    if (look.live) {
      if (look.tone > 0) { ctx.fillStyle = shade(look.tone); ctx.fillRect(0, 0, W, H); }
    } else if (src) {
      const p = place(src, H, look.zoom, look.ox, look.oy);
      ctx.drawImage(src, p.x, p.y, p.dw, p.dh);
      if (look.tone > 0) { ctx.fillStyle = shade(look.tone); ctx.fillRect(0, 0, W, H); }
    } else if (!light) {
      const g = ctx.createRadialGradient(W * 0.8, H * 0.15, 0, W * 0.8, H * 0.15, H * 0.9);
      g.addColorStop(0, '#2a0b10'); g.addColorStop(1, '#000');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    }
    // 글씨가 잘 보이게 아래쪽과 위쪽을 살짝 눌러 줌
    const bottom = ctx.createLinearGradient(0, H * 0.4, 0, H);
    bottom.addColorStop(0, shade(0)); bottom.addColorStop(1, shade(0.78));
    ctx.fillStyle = bottom; ctx.fillRect(0, 0, W, H);
    const top = ctx.createLinearGradient(0, 0, 0, 320 * kb);
    top.addColorStop(0, shade(0.45)); top.addColorStop(1, shade(0));
    ctx.fillStyle = top; ctx.fillRect(0, 0, W, 320 * kb);
  }

  const X = 80, maxW = W - 160, LH = Math.round(58 * ks), M = Math.round(150 * kb);
  const dateTxt = w.date.replace(/-/g, '.');
  const own = OWN_HEADER.includes(tpl);
  const logoAt = (x: number, y: number, px: number, color = fg) => {
    const five = look.color === 'burgundy' ? OFF : look.color === 'black' ? BURGUNDY : BURG_TEXT;
    drawArt(ctx, WORD, x, y - px * LOGO_H, px * LOGO_H, { white: color, grey: color, red: five });
  };
  ctx.fillStyle = fg; ctx.textBaseline = 'alphabetic';

  if (o.logo && !own) logoAt(X, M, 56 * ks);
  if (o.date && !own) {
    ctx.font = SG(36 * ks, 700); ctx.textAlign = 'right';
    ctx.fillText(dateTxt, W - X, M - 4); ctx.textAlign = 'left';
  }

  const extras: string[] = [];
  if (o.level && level) extras.push(level);
  if (o.moves) extras.push(...wodLines(w)); // 와드 내용은 전부 (잘리지 않게 아래 exFit이 크기를 맞춤)
  if (o.muscles) { const ms = musclesOf(w); if (ms.length) extras.push(ms.join(' · ')); }
  if (o.streak && st > 1) extras.push(`${st}일 연속`);
  const res = displayResult(w.format, w.result) || w.format.toUpperCase();
  const nm = wodName(w).toUpperCase();
  const showPR = o.pr && w.pr;

  const pr = (x: number, y: number, align: 'left' | 'center' | 'right', bg = accent, tc = onAccent) => {
    ctx.font = `400 ${Math.round(44 * k)}px Anton`;
    const pad = 22 * k, tw = ctx.measureText('PR').width + pad * 2;
    const left = align === 'left' ? x : align === 'center' ? x - tw / 2 : x - tw;
    ctx.fillStyle = bg; ctx.fillRect(left, y - 58 * k, tw, 70 * k);
    ctx.fillStyle = tc; ctx.textAlign = 'left'; ctx.fillText('PR', left + pad, y - 6 * k);
    ctx.fillStyle = fg;
  };
  // 와드 줄(extras): 주어진 칸(room)에 다 들어가게 접고 줄임. 넉넉하면 원래 크기(38)
  const EXF = (px: number) => `400 ${Math.round(px)}px "Noto Sans KR"`;
  const EX0 = 38 * ks, EXMIN = 26 * ks;
  const exFit = (list: string[], wMax: number, room: number, cols = true) => fitBlock(ctx, list, EXF, wMax, Math.max(0, room), EX0, EXMIN, LH / (38 * ks), cols);
  /** 최소 글씨(EXMIN)로도 room에 안 들어갈 때 모자란 높이 → 큰 숫자를 그만큼 줄이는 데 씀 */
  const exShort = (list: string[], wMax: number, room: number, cols = true) => Math.max(0, minHeight(ctx, list, EXF, wMax, EXMIN, LH / (38 * ks), cols) - room);
  const exDraw = (b: Block, x: number, yTop: number, align: CanvasTextAlign) => { ctx.globalAlpha = 0.85; drawBlock(ctx, b, x, yTop, align); ctx.globalAlpha = 1; ctx.textAlign = 'left'; };
  /** 아래(yBottom)에 붙여 그리고 블록 맨 위 y를 돌려줌 */
  const lines = (list: string[], x: number, yBottom: number, align: CanvasTextAlign, room = yBottom - M * 0.6, wMax = maxW) => {
    if (!list.length) return yBottom;
    const b = exFit(list, wMax, room); exDraw(b, x, yBottom - b.h, align);
    return yBottom - b.h;
  };

  const fmtBits = w.sport === 'crossfit' ? [w.format.toUpperCase(), w.rx ? 'RX' : 'SCALED'] : [...new Set(['HYROX', w.format.toUpperCase()])];
  const spaced = (px: number) => { (ctx as unknown as { letterSpacing: string }).letterSpacing = `${Math.round(px)}px`; };
  const panelFill = light ? 'rgba(255,255,255,0.72)' : 'rgba(0,0,0,0.62)';

  if (tpl === 'poster') {
    let ty = M;
    if (o.logo) { logoAt(X, ty, 48 * ks); ty += 86 * ks; }
    const npx = fit(ctx, nm, maxW - (showPR ? 140 * ks : 0), 110 * k, 44);
    ctx.font = fontFor(nm, npx); ctx.fillText(nm, X, ty + npx * 0.75);
    if (showPR) pr(W - X, ty + npx * 0.75, 'right');
    ty += npx * 0.75 + 52 * ks;
    spaced(4 * ks); ctx.font = SG(30 * ks); ctx.globalAlpha = 0.85;
    ctx.fillText([...fmtBits, o.date ? dateTxt : ''].filter(Boolean).join(' · '), X, ty); ctx.globalAlpha = 1; spaced(0);
    ctx.font = fontFor(res, 100); const w100 = ctx.measureText(res).width;
    let px = Math.min(100 * (W * 1.06) / w100 * look.ts, H * 0.46);
    const base = H - 18 * kb;
    if (extras.length) {
      const bTop = ty + 30 * ks, room = () => base - px * 0.8 - 40 * ks - bTop;
      const d = exShort(extras, maxW, room());
      if (d > 0) px = Math.max(px * 0.45, px - d / 0.8);
      const b = exFit(extras, maxW, room()); exDraw(b, X, bTop, 'left'); ty = bTop + b.h;
    }
    ctx.font = fontFor(res, px);
    ctx.fillText(res, -14, base);
    const base2 = base - px * 0.86, top2 = base2 - px * 0.8;
    if (top2 > ty + 30 * ks) { ctx.lineWidth = 3; ctx.strokeStyle = fg; ctx.globalAlpha = 0.9; ctx.strokeText(res, -14, base2); ctx.globalAlpha = 1; }
    return;
  }
  if (tpl === 'minimal') {
    const yb = H - M;
    spaced(5 * ks); ctx.font = SG(28 * ks); ctx.globalAlpha = 0.8;
    if (o.date) ctx.fillText(dateTxt, X, yb);
    ctx.globalAlpha = 1; spaced(0);
    if (o.logo) { const lw = artWidth(WORD, 34 * ks * LOGO_H); logoAt(W - X - lw, yb, 34 * ks); }
    const l1 = yb - 50 * ks;
    ctx.fillRect(X, l1, maxW, 2);
    let rpx = fit(ctx, res, maxW, 190 * k, 70);
    const ryOf = () => l1 - 34 * k - rpx * 0.8 - 40 * k - 26 * ks;
    if (extras.length) { const d = exShort(extras, maxW, ryOf() - 60 * ks - M * 0.6); if (d > 0) rpx = Math.max(rpx * 0.5, rpx - d / 0.8); }
    ctx.font = fontFor(res, rpx); ctx.fillText(res, X - 4, l1 - 34 * k);
    const l2 = l1 - 34 * k - rpx * 0.8 - 40 * k;
    ctx.fillRect(X, l2, maxW, 2);
    const ry = l2 - 26 * ks;
    const tag = [w.sport === 'crossfit' ? (w.rx ? 'RX' : 'SC') : 'HX', showPR ? 'PR' : ''].filter(Boolean).join(' · ');
    spaced(6 * ks); ctx.font = SG(32 * ks, 700); const tagW = ctx.measureText(tag).width;
    let npx = 32 * ks; while (npx > 16 && (ctx.font = SG(npx, 700), ctx.measureText(nm).width > maxW - tagW - 40)) npx -= 1;
    ctx.fillText(nm, X, ry);
    ctx.font = SG(32 * ks, 700); ctx.textAlign = 'right';
    if (showPR) ctx.fillStyle = look.color === 'white' ? OFF : accent;
    ctx.fillText(tag, W - X, ry); ctx.fillStyle = fg; ctx.textAlign = 'left'; spaced(0);
    if (extras.length) lines(extras, X, ry - 60 * ks, 'left', ry - 60 * ks - M * 0.6);
    return;
  }
  if (tpl === 'receipt') {
    const px0 = 70, pw = W - px0 * 2, pad = 44 * ks;
    const rows: [string, string][] = [];
    if (w.sport === 'crossfit' && w.sets && w.sets > 1) rows.push([w.format === '근력' ? 'SETS' : 'ROUNDS', String(w.sets)]);
    for (const mv of w.moves) { // 동작은 전부 (2026-12-04)
      const unit = mv.kind === 'd' ? 'm' : mv.kind === 'c' ? 'cal' : '';
      const amt = /^\d+$/.test(mv.amount) ? mv.amount + unit : mv.amount;
      rows.push([moveName(mv).toUpperCase(), [mv.kg ? mv.kg + 'lb' : '', amt].filter(Boolean).join(' · ')]);
    }
    if (o.muscles) { const ms = musclesOf(w); if (ms.length) rows.push(['MUSCLES', ms.slice(0, 3).join(' · ')]); }
    if (o.level && level) rows.push(['LEVEL', level.replace(/^.*LV\./, 'LV.')]);
    if (o.streak && st > 1) rows.push(['STREAK', `${st}일`]);
    const npx = fit(ctx, nm, pw - pad * 2, 96 * k, 40);
    let rpx = fit(ctx, res, pw - pad * 2 - (showPR ? 150 * ks : 0), 170 * k, 60);
    const foot = meta.prev || o.logo ? 56 * ks : 0;
    const inner = pw - pad * 2;
    // 줄 글씨 크기: 패널이 화면 안에 다 들어갈 때까지 줄임. 이름이 길면 줄을 접음
    const layout = (fpx: number) => {
      ctx.font = SG(fpx, 500);
      const rh = fpx * 2.2, line = fpx * 1.25;
      const out = rows.map(([lab, val]) => {
        const vw = Math.min(ctx.measureText(val).width, inner * 0.6);
        const vals = wrapLine(ctx, val, inner * 0.6);
        const labs = wrapLine(ctx, lab, inner - vw - 24 * ks);
        const n = Math.max(labs.length, vals.length);
        return { labs, vals, h: rh + (n - 1) * line };
      });
      return { fpx, line, rh, out, total: out.reduce((a, r) => a + r.h, 0) };
    };
    const fixed = () => pad + 34 * ks + 16 * ks + npx * 0.8 + 24 * ks + 30 * ks + rpx * 0.82 + foot + pad;
    const maxPh = H - M * 0.6 - M * 0.8;
    let lay = layout(30 * ks);
    while (lay.fpx > 15 && fixed() + lay.total > maxPh) lay = layout(lay.fpx - 1);
    if (fixed() + lay.total > maxPh) rpx = Math.max(50, rpx - (fixed() + lay.total - maxPh) / 0.82);
    const ph = fixed() + lay.total;
    const py = Math.max(M * 0.6, H - M * 0.8 - ph);
    ctx.fillStyle = panelFill; ctx.fillRect(px0, py, pw, ph); ctx.strokeStyle = fg; ctx.globalAlpha = 0.28; ctx.lineWidth = 2; ctx.strokeRect(px0 + 1, py + 1, pw - 2, ph - 2); ctx.globalAlpha = 1; ctx.fillStyle = fg;
    const L = px0 + pad, R = px0 + pw - pad;
    let y = py + pad + 26 * ks;
    spaced(4 * ks); ctx.font = SG(26 * ks); ctx.globalAlpha = 0.75;
    ctx.fillText([o.date ? dateTxt : '', ...fmtBits].filter(Boolean).join(' · '), L, y); ctx.globalAlpha = 1; spaced(0);
    y += 16 * ks + npx * 0.8;
    ctx.font = fontFor(nm, npx); ctx.fillText(nm, L, y);
    y += 24 * ks;
    ctx.setLineDash([10, 9]); ctx.lineWidth = 2;
    for (const r of lay.out) {
      ctx.font = SG(lay.fpx, 500);
      const b0 = y + lay.rh * 0.62;
      r.labs.forEach((t, i) => { ctx.textAlign = 'left'; ctx.fillText(t, L, b0 + i * lay.line); });
      r.vals.forEach((t, i) => { ctx.textAlign = 'right'; ctx.fillText(t, R, b0 + i * lay.line); });
      ctx.textAlign = 'left';
      y += r.h; ctx.globalAlpha = 0.35; ctx.beginPath(); ctx.moveTo(L, y); ctx.lineTo(R, y); ctx.strokeStyle = fg; ctx.stroke(); ctx.globalAlpha = 1;
    }
    ctx.setLineDash([]);
    y += 30 * ks + rpx * 0.82;
    ctx.font = SG(28 * ks, 700); spaced(4 * ks); ctx.globalAlpha = 0.75; ctx.fillText('TOTAL', L, y - rpx * 0.82 + 30 * ks); ctx.globalAlpha = 1; spaced(0);
    if (showPR) pr(L, y, 'left');
    ctx.textAlign = 'right'; ctx.font = fontFor(res, rpx); ctx.fillText(res, R + 4, y); ctx.textAlign = 'left';
    if (foot) {
      y += 50 * ks; ctx.font = SG(24 * ks); ctx.globalAlpha = 0.75;
      if (meta.prev) ctx.fillText(`지난 기록 ${meta.prev}${meta.cmp ? '  ·  ' + meta.cmp : ''}`, L, y);
      ctx.globalAlpha = 1;
      if (o.logo) { const lw = artWidth(WORD, 30 * ks * LOGO_H); logoAt(R - lw, y, 30 * ks); }
    }
    return;
  }
  if (tpl === 'stamp') {
    const cx = W / 2;
    let R0 = Math.min(W / 2 - 70, 330 * k);
    if (extras.length) { const d = exShort(extras, maxW, H - M - 2 * R0 - 40 * ks - M * 0.6); if (d > 0) R0 = Math.max(R0 * 0.55, R0 - d / 2); }
    const cy = H - M - R0 - (extras.length ? 0 : 20 * kb);
    ctx.strokeStyle = fg; ctx.lineWidth = 7 * ks; ctx.beginPath(); ctx.arc(cx, cy, R0, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R0 - 84 * k, 0, Math.PI * 2); ctx.stroke();
    // 둘레 글씨
    const ringR = R0 - 44 * k, seg = `${nm} · ${o.date ? dateTxt + ' · ' : ''}${o.logo ? 'ZONE5 · ' : ''}`;
    ctx.font = SG(32 * k, 700); ctx.textBaseline = 'middle';
    let ring = seg; const circ = Math.PI * 2 * ringR;
    while (ctx.measureText(ring + seg).width < circ) ring += seg;
    const f = circ / ctx.measureText(ring).width; let a = -Math.PI / 2;
    for (const ch of ring) {
      const cw = ctx.measureText(ch).width * f;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(a + cw / 2 / ringR); ctx.translate(0, -ringR); ctx.fillText(ch, -ctx.measureText(ch).width / 2, 0); ctx.restore();
      a += cw / ringR;
    }
    ctx.textBaseline = 'alphabetic';
    const inner = (R0 - 84 * k) * 2 * 0.82;
    const rpx = fit(ctx, res, inner, 230 * k, 60);
    ctx.textAlign = 'center'; ctx.font = fontFor(res, rpx); ctx.fillText(res, cx, cy + rpx * 0.36);
    spaced(4 * ks); ctx.font = SG(26 * ks, 700); ctx.globalAlpha = 0.85; ctx.fillText(fmtBits.join(' · '), cx, cy + rpx * 0.36 + 52 * ks); ctx.globalAlpha = 1; spaced(0);
    ctx.textAlign = 'left';
    if (showPR) pr(cx, cy - rpx * 0.5 - 20 * k, 'center');
    if (extras.length) lines(extras, cx, cy - R0 - 40 * ks, 'center', cy - R0 - 40 * ks - M * 0.6);
    return;
  }
  if (tpl === 'vertical') {
    const len = H - M - (M + 110 * kb);
    ctx.font = fontFor(res, 100); const w100 = ctx.measureText(res).width;
    // 와드 줄이 있으면 오른쪽에 자리를 남기도록 세로 숫자 굵기(폭)를 제한
    const capMax = extras.length ? W * 0.3 : W * 0.5;
    const px = Math.min(100 * len / w100, capMax / 0.8) * Math.min(1, look.ts);
    const cap = px * 0.8;
    ctx.save(); ctx.translate(X + cap - 6, H - M); ctx.rotate(-Math.PI / 2); ctx.font = fontFor(res, px); ctx.fillText(res, 0, 0); ctx.restore();
    const nx = X + cap + 40 * k;
    const npx = fit(ctx, nm, H - M - (M + 110 * kb), extras.length ? 90 * k : 110 * k, 40);
    ctx.save(); ctx.translate(nx + npx * 0.75, H - M); ctx.rotate(-Math.PI / 2); ctx.font = fontFor(nm, npx); ctx.fillText(nm, 0, 0); ctx.restore();
    const barX = nx + npx * 0.75 + 26 * k;
    ctx.fillStyle = accent; ctx.fillRect(barX, H - M - 220 * kb, 8, 220 * kb); ctx.fillStyle = fg;
    if (showPR) pr(W - X, M + 110 * kb, 'right');
    if (extras.length) { const top = M + 110 * kb + (showPR ? 40 * k : 0) + 30 * ks; lines(extras, W - X, H - M, 'right', H - M - top, W - X - barX - 40); }
    return;
  }
  if (tpl === 'frame') {
    const inset = 44 * kb;
    ctx.strokeStyle = fg; ctx.lineWidth = 3; ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
    const tx = inset + 40 * kb, ty = inset + 74 * ks;
    if (o.logo) logoAt(tx, ty, 50 * ks);
    spaced(4 * ks); ctx.font = SG(28 * ks, 700);
    if (o.date) { ctx.textAlign = 'right'; ctx.fillText(dateTxt, W - tx, ty - 4); ctx.textAlign = 'left'; }
    ctx.save(); ctx.translate(W - inset - 24 * ks, H / 2); ctx.rotate(Math.PI / 2); ctx.textAlign = 'center'; ctx.globalAlpha = 0.8; ctx.fillText(fmtBits.join('  ·  '), 0, 0); ctx.restore(); spaced(0);
    const bx = tx, by = H - inset - 70 * kb, mw = W - tx * 2 - 40;
    let rpx = fit(ctx, res, mw, 300 * k, 90);
    const npx0 = fit(ctx, nm, mw, 110 * k, 44);
    const bigH = () => 30 * ks + rpx * 0.95 + npx0 + (showPR ? 90 * ks : 0);
    const roomF = () => by - (ty + 50 * ks) - bigH();
    if (extras.length) { const d = exShort(extras, mw, roomF()); if (d > 0) rpx = Math.max(rpx * 0.5, rpx - d / 0.95); }
    let y = extras.length ? lines(extras, bx, by, 'left', roomF(), mw) - 30 * ks : by;
    ctx.font = fontFor(res, rpx); ctx.fillText(res, bx - 6, y);
    y -= rpx * 0.95;
    const npx = npx0;
    ctx.font = fontFor(nm, npx); ctx.fillText(nm, bx, y);
    if (showPR) { ctx.font = fontFor(nm, npx); const nw = ctx.measureText(nm).width; if (bx + nw + 150 * ks < W - tx) pr(bx + nw + 24 * ks, y, 'left'); else pr(bx, y - npx - 16 * ks, 'left'); }
    return;
  }
  if (tpl === 'splits' && w.splits?.length) {
    const main = w.splits.filter((x) => x.label !== 'Roxzone');
    const total = w.splits.reduce((a, x) => a + x.sec, 0);
    const big = res || hms(total);
    const gx = X, gw = maxW, gh = Math.min(420 * k, H * 0.3), gb = H - M - 40 * ks;
    const rpx = fit(ctx, big, maxW, 200 * k, 80);
    const ry = gb - gh - 120 * ks;
    if (showPR) pr(gx, ry - rpx * 0.85 - 24 * k, 'left');
    ctx.font = fontFor(big, rpx); ctx.fillText(big, gx - 4, ry);
    spaced(4 * ks); ctx.font = SG(28 * ks, 700); ctx.globalAlpha = 0.85;
    ctx.fillText([nm !== 'HYROX' ? nm : 'HYROX', o.date ? dateTxt : ''].filter(Boolean).join(' · '), gx, ry + 56 * ks); ctx.globalAlpha = 1; spaced(0);
    if (extras.length) lines(extras, W - X, ry - rpx * 0.85 - 30 * k, 'right');
    const max = Math.max(...main.map((x) => x.sec)), worst = main.findIndex((x) => x.sec === max);
    const gap = 6, bw = (gw - gap * (main.length - 1)) / main.length;
    main.forEach((x, i) => {
      const h = Math.max(0.14, x.sec / max) * gh;
      ctx.globalAlpha = i === worst ? 1 : x.label.startsWith('Run') ? 0.92 : 0.45;
      ctx.fillStyle = i === worst ? (look.color === 'burgundy' ? OFF : look.color === 'black' ? BURGUNDY : BURG_TEXT) : fg;
      ctx.fillRect(gx + i * (bw + gap), gb - h, bw, h);
    });
    ctx.globalAlpha = 1; ctx.fillStyle = fg;
    ctx.font = SG(24 * ks, 700); ctx.globalAlpha = 0.8;
    ctx.fillText('RUN 1', gx, gb + 38 * ks);
    ctx.textAlign = 'right'; ctx.fillText(main[main.length - 1].label.toUpperCase().slice(0, 12), gx + gw, gb + 38 * ks);
    ctx.textAlign = 'center'; ctx.globalAlpha = 1; ctx.fillText(`최장 · ${main[worst].label} ${hms(max)}`, gx + gw / 2, gb + 38 * ks); ctx.textAlign = 'left';
    return;
  }
  if (tpl === 'center') {
    if (!sticker) { ctx.fillStyle = shade(0.3); ctx.fillRect(0, 0, W, H); ctx.fillStyle = fg; }
    const cx = W / 2;
    let rpx = fit(ctx, res, maxW, 340 * k, 100);
    const npx = fit(ctx, nm, maxW, 110 * k, 48);
    const topLim = (o.logo || o.date ? M + 50 * ks : M * 0.6);
    // 가운데 묶음(PR·이름·선·기록) 높이: 기록 기준선 위로 얼마나 올라가는지
    const above = () => rpx * 0.95 + 26 * k + 8 + 34 * k + npx + (showPR ? 100 * k : 0);
    let ry = H * 0.5 + rpx * 0.38;
    if (extras.length) {
      const room = () => H - M - (ry + 50 * k);
      let d = exShort(extras, maxW, room());
      if (d > 0) { ry = Math.min(ry, Math.max(topLim + above(), ry - d)); d = exShort(extras, maxW, room()); } // 묶음을 위로 올림
      if (d > 0) { const nr = Math.max(rpx * 0.5, rpx - d / 1.33); ry -= (rpx - nr) * 0.95; rpx = nr; }
    }
    ctx.textAlign = 'center';
    ctx.font = fontFor(res, rpx); ctx.fillText(res, cx, ry);
    const lineY = ry - rpx * 0.95 - 26 * k;
    ctx.fillStyle = accent; ctx.fillRect(cx - 60, lineY, 120, 8); ctx.fillStyle = fg;
    ctx.font = fontFor(nm, npx); ctx.fillText(nm, cx, lineY - 34 * k);
    ctx.textAlign = 'left';
    if (showPR) pr(cx, lineY - 34 * k - npx - 30 * k, 'center');
    if (extras.length) { const b = exFit(extras, maxW, H - M - (ry + 50 * k)); exDraw(b, cx, sticker ? ry + 50 * k : H - M - b.h, 'center'); }
    return;
  }
  if (tpl === 'split') {
    const npx = fit(ctx, nm, maxW, 170 * k, 64);
    let y = 260 * k + npx;
    ctx.font = fontFor(nm, npx); ctx.fillText(nm, X, y);
    y += 26 * k; ctx.fillStyle = accent; ctx.fillRect(X, y, 140, 8); ctx.fillStyle = fg;
    let rpx = fit(ctx, res, maxW, 360 * k, 100);
    const bTop = y + 48 * k;
    const room = () => H - M - rpx * 0.95 - (showPR ? 110 * k : 40 * k) - bTop;
    if (extras.length) {
      const d = exShort(extras, maxW, room()); if (d > 0) rpx = Math.max(rpx * 0.45, rpx - d / 0.95);
      exDraw(exFit(extras, maxW, room()), X, bTop, 'left');
    }
    ctx.textAlign = 'right'; ctx.font = fontFor(res, rpx); ctx.fillText(res, W - X + 6, H - M); ctx.textAlign = 'left';
    if (showPR) pr(W - X, H - M - rpx * 0.95 - 20 * k, 'right');
    return;
  }
  if (tpl === 'band') {
    let rpx = fit(ctx, res, maxW, 240 * k, 90);
    const npx = fit(ctx, nm, maxW, 90 * k, 44);
    const topLim = (o.logo || o.date ? M + 50 * ks : M * 0.6) + (showPR ? 100 * k : 0);
    const fixedH = () => 90 * k + npx + 24 * k + rpx * 0.95 + 110 * k + (extras.length ? 40 * k : 0);
    let b: Block | null = null;
    if (extras.length) {
      const d = exShort(extras, maxW, H - topLim - fixedH()); if (d > 0) rpx = Math.max(rpx * 0.5, rpx - d / 0.95);
      b = exFit(extras, maxW, H - topLim - fixedH());
    }
    const bandH = fixedH() + (b ? b.h : 0);
    const top = H - bandH;
    ctx.fillStyle = accent; ctx.fillRect(0, top, W, bandH); ctx.fillStyle = onAccent;
    let y = top + 90 * k + npx * 0.8;
    ctx.font = fontFor(nm, npx); ctx.fillText(nm, X, y);
    y += 24 * k + rpx * 0.95;
    ctx.font = fontFor(res, rpx); ctx.fillText(res, X - 4, y);
    if (b) { ctx.fillStyle = onAccent; exDraw(b, X, y + 40 * k, 'left'); ctx.fillStyle = fg; }
    if (showPR) pr(X, top - 30 * k, 'left', fg, look.color === 'black' ? OFF : accent);
    return;
  }

  // bottom (기본)
  let rpx = fit(ctx, res, maxW, 320 * k, 100);
  let npx = fit(ctx, nm, maxW, 130 * k, 52);
  const topLim = o.logo || o.date ? M + 50 * ks : M * 0.6;
  const room = () => H - M - topLim - (40 * k + rpx * 0.95 + npx + 20 * k + (showPR ? 80 * k : 0));
  if (extras.length) {
    let d = exShort(extras, maxW, room());
    if (d > 0) { rpx = Math.max(rpx * 0.5, rpx - d / 0.95); d = exShort(extras, maxW, room()); }
    if (d > 0) npx = Math.max(npx * 0.6, npx - d);
  }
  let y = extras.length ? lines(extras, X, H - M, 'left', room()) - 40 * k : H - M;
  ctx.font = fontFor(res, rpx); ctx.fillText(res, X - 6, y);
  y -= rpx * 0.95;
  ctx.font = fontFor(nm, npx); ctx.fillText(nm, X, y);
  y -= npx + 20 * k;
  if (showPR) pr(X, y, 'left');
}

/** 투명 스티커: 글씨가 있는 부분만 남기고 잘라 냄 */
function cropToInk(from: HTMLCanvasElement, to: HTMLCanvasElement, pad = 28) {
  const c = from.getContext('2d')!;
  const { width: w, height: h } = from;
  const d = c.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (d[row + x * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    }
  }
  if (x1 < 0) { to.width = 1; to.height = 1; return; }
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  to.width = x1 - x0 + 1; to.height = y1 - y0 + 1;
  const t = to.getContext('2d')!;
  t.clearRect(0, 0, to.width, to.height);
  t.drawImage(from, x0, y0, to.width, to.height, 0, 0, to.width, to.height);
}

/** 스티커: 잘라 낸 기록 위에 로고·날짜 한 줄을 붙여 한 덩어리로 */
function stickerize(work: HTMLCanvasElement, view: HTMLCanvasElement, logo: boolean, date: string, color: Color) {
  const body = document.createElement('canvas');
  cropToInk(work, body);
  if (!logo && !date) { view.width = body.width; view.height = body.height; view.getContext('2d')!.drawImage(body, 0, 0); return; }
  const head = 72, pad = 28;
  view.width = Math.max(body.width, 520); view.height = body.height + head;
  const c = view.getContext('2d')!;
  c.clearRect(0, 0, view.width, view.height);
  c.drawImage(body, 0, head);
  const { fg } = PALETTE[color];
  c.textBaseline = 'alphabetic'; c.fillStyle = fg;
  if (logo) {
    drawArt(c, WORD, pad, head + 6 - 36, 36, { white: fg, grey: fg, red: color === 'burgundy' ? OFF : BURGUNDY });
    c.fillStyle = fg;
  }
  if (date) { c.font = '700 34px "Space Grotesk", "Noto Sans KR"'; c.textAlign = 'right'; c.fillText(date, view.width - pad, head + 4); c.textAlign = 'left'; }
}

/** 큰 사진은 줄여서 들고 있고(빠르게), 흑백 버전도 미리 만들어 둠 */
function prepare(img: HTMLImageElement | HTMLCanvasElement, bw: boolean): HTMLCanvasElement {
  const iw = img instanceof HTMLImageElement ? img.naturalWidth : img.width, ih = img instanceof HTMLImageElement ? img.naturalHeight : img.height;
  const s = Math.min(1, 2400 / Math.max(iw, ih));
  const c = document.createElement('canvas');
  c.width = Math.round(iw * s); c.height = Math.round(ih * s);
  const x = c.getContext('2d')!;
  x.drawImage(img, 0, 0, c.width, c.height);
  if (bw) {
    const data = x.getImageData(0, 0, c.width, c.height);
    const p = data.data;
    for (let i = 0; i < p.length; i += 4) {
      // 살짝 대비를 올린 흑백 (공격적인 느낌)
      const l = 0.299 * p[i] + 0.587 * p[i + 1] + 0.114 * p[i + 2];
      const v = Math.max(0, Math.min(255, (l - 128) * 1.15 + 128));
      p[i] = p[i + 1] = p[i + 2] = v;
    }
    x.putImageData(data, 0, 0);
  }
  return c;
}

// 크롬은 한 화면에서 두 번째 다운로드부터 '여러 파일 다운로드' 권한을 확인함 (차단돼 있으면 조용히 막힘)
let downloads = 0;
const isSamsung = /SamsungBrowser/i.test(navigator.userAgent);

/** 두 번째 저장부터 막힐 때: 권한 허용 방법 */
function DownloadHelp({ video = false }: { video?: boolean }) {
  const site = location.host;
  return (
    <div style={{ width: '100%', maxWidth: 420, background: '#151515', border: '1px solid #333', borderRadius: 12, padding: '12px 14px', fontSize: 13, lineHeight: 1.55, textAlign: 'left' }}>
      <b style={{ fontSize: 14 }}>두 번째 저장부터 안 되나요?</b>
      <div className="muted" style={{ marginTop: 4 }}>휴대폰이 이 사이트의 ‘여러 파일 다운로드’를 막고 있어서예요. 한 번만 허용하면 계속 저장돼요.</div>
      <ol style={{ margin: '8px 0 0', paddingLeft: 18 }}>
        <li><b>크롬</b> 앱을 열고 오른쪽 위 <b>⋮ → 설정</b></li>
        <li><b>사이트 설정 → 자동 다운로드</b></li>
        <li>켜고, ‘차단됨’ 목록에 <b>{site}</b>가 있으면 눌러서 <b>허용</b></li>
        <li>zone5로 돌아와 <b>다시 다운로드</b></li>
      </ol>
      {isSamsung && <div className="muted" style={{ marginTop: 6 }}>삼성 인터넷이면 메뉴 → 설정 → 사이트 및 다운로드에서 {site}의 다운로드를 허용해 주세요.</div>}
      {!video && <div className="muted" style={{ marginTop: 6 }}>설정을 안 바꿔도 위 카드를 <b>길게 눌러 ‘이미지 다운로드’</b>하면 언제나 저장돼요.</div>}
    </div>
  );
}

/** 고른 영상을 카드 안에서 반복 재생 (소리는 끔). 고른 구간만 돌려 보여 줌 */
function ClipView({ clip, start, end, bw, paused, box }: { clip: Clip; start: number; end: number; bw: boolean; paused: boolean; box: React.CSSProperties }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (v.currentTime < start || v.currentTime >= end) v.currentTime = start;
    if (paused) { v.pause(); return; }
    const back = () => { v.currentTime = start; void v.play().catch(() => {}); };
    const tick = () => { if (!v.seeking && (v.currentTime >= end || v.currentTime < start - 0.3)) back(); };
    v.addEventListener('timeupdate', tick); v.addEventListener('ended', back);
    void v.play().catch(() => {});
    return () => { v.removeEventListener('timeupdate', tick); v.removeEventListener('ended', back); };
  }, [clip, start, end, paused]);
  return <video ref={ref} src={clip.url} muted playsInline preload="auto" aria-hidden="true" style={{ position: 'absolute', maxWidth: 'none', objectFit: 'fill', filter: bw ? 'grayscale(1)' : undefined, ...box }} />;
}

const VIDEO_MSG: Record<Exclude<VideoError, 'canceled'>, string> = {
  unsupported: '이 브라우저에서는 영상을 만들 수 없어요. 크롬을 최신으로 업데이트해 주세요',
  codec: '이 영상은 형식을 읽을 수 없어요. 다른 영상을 골라 주세요'
};
const videoErr = (e: unknown) => VIDEO_MSG[(e as { code?: 'unsupported' | 'codec' })?.code || 'codec'] || VIDEO_MSG.codec;

export function Share({ id }: { id: number }) {
  const { profile, toast } = useSession();
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], null as Workout[] | null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [clip, setClip] = useState<Clip | null>(null); // 사진 대신 영상 (2027-01-02 Jay)
  const [opening, setOpening] = useState(false);
  const [cut, setCut] = useState({ start: 0, len: 0 });
  const [sound, setSound] = useState(true);
  const [making, setMaking] = useState<number | null>(null); // 만드는 중 0~1
  const [made, setMade] = useState<{ file: File; url: string } | null>(null);
  const abort = useRef<AbortController | null>(null);
  const vidRef = useRef<HTMLInputElement>(null);
  const [bw, setBw] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [tone, setTone] = useState(0);
  const [ts, setTs] = useState(1);
  const [mode, setModeState] = useState<Mode>(() => stored(KEY.mode, MODES.map((m) => m.k), 'overlay'));
  const setMode = (m: Mode) => { setModeState(m); keep(KEY.mode, m); };
  const [preset, setPresetState] = useState<number>(() => { const n = Number(stored(KEY.preset, Array.from({ length: PRESET_COUNT }, (_, i) => String(i)), '0')); return n; });
  const setPreset = (n: number) => { setPresetState(n); keep(KEY.preset, String(n)); };
  const [o, setO] = useState<Record<Opt, boolean>>({ pr: true, level: false, moves: true, muscles: false, streak: false, date: false, logo: true });
  const [tpl, setTplState] = useState<Tpl>(() => stored(KEY.tpl, TPLS.map((t) => t.k), 'bottom'));
  const [ratio, setRatioState] = useState<Ratio>(() => stored(KEY.ratio, RATIOS.map((r) => r.k), '9:16'));
  const [color, setColorState] = useState<Color>(() => stored(KEY.color, COLORS.map((c) => c.k), 'white'));
  const setTpl = (t: Tpl) => { setTplState(t); keep(KEY.tpl, t); };
  const setRatio = (r: Ratio) => { setRatioState(r); keep(KEY.ratio, r); };
  const setColor = (c: Color) => { setColorState(c); keep(KEY.color, c); };
  const workRef = useRef<HTMLCanvasElement | null>(null);
  const viewRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ d: number; z: number } | null>(null);
  // 저장·공유 버튼을 누르는 순간 바로 쓸 수 있게 완성된 이미지 파일을 미리 만들어 둠
  // (누른 뒤 만들면 사진이 들어간 카드는 시간이 걸려 휴대폰이 공유·다운로드를 막음)
  const ready = useRef<{ file: File; key: string } | null>(null);
  const [saveUrl, setSaveUrl] = useState<string | null>(null);
  const [help, setHelp] = useState(false);

  const sorted = ws ? [...ws].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)) : [];
  const w = sorted.find((x) => x.id === id) || sorted[0];
  const st = ws ? streak(ws) : 0;
  const lvText = useMemo(() => { if (!FEATURES.levels || !ws || !w) return ''; const l = levels(ws, profile).sports.find((x) => x.id === w.sport); return l ? `${w.sport === 'crossfit' ? 'CROSSFIT' : 'HYROX'} LV.${l.level}` : ''; }, [ws, w, profile]);
  const src = useMemo(() => { const from = clip ? clip.poster : img; return from ? prepare(from, bw) : null; }, [img, clip, bw]);
  const H = RATIOS.find((r) => r.k === ratio)!.h;
  const sticker = mode === 'sticker';
  const overlay = mode === 'overlay';
  const live = !!clip && !sticker; // 배경이 영상
  const hasSplits = !!(w && w.sport === 'hyrox' && w.splits?.length);
  const tplList = TPLS;
  const tplNow: Tpl = TPLS.some((t) => t.k === tpl) ? tpl : 'bottom';
  const meta = useMemo<Meta>(() => {
    if (!ws || !w) return { level: lvText };
    const prev = ws.filter((x) => x.id !== w.id && sameWod(x, w) && (x.date < w.date || (x.date === w.date && x.createdAt < w.createdAt)) && x.result).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))[0];
    if (!prev) return { level: lvText };
    const c = compareText(w.format, w.result, prev.result);
    return { level: lvText, prev: displayResult(prev.format, prev.result), cmp: c?.text.replace('지난번보다 ', '') };
  }, [ws, w, lvText]);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!w || !viewRef.current) return;
    let alive = true;
    let prepT: ReturnType<typeof setTimeout> | undefined;
    ready.current = null;
    const work = workRef.current || (workRef.current = document.createElement('canvas'));
    const look: Look = { H: sticker ? 1350 : H, sticker, color, zoom, ox: pan.x, oy: pan.y, tone, ts, live };
    const drawn = overlay
      ? drawOverlay(work, w, src, { H, zoom, ox: pan.x, oy: pan.y, tone, ts, live }, preset)
      : draw(work, w, sticker ? null : src, sticker ? { ...o, logo: false, date: false } : o, st, tplNow, look, meta);
    drawn.then(() => {
      if (!alive || !viewRef.current) return;
      const view = viewRef.current;
      if (sticker) stickerize(work, view, o.logo, o.date ? w.date.replace(/-/g, '.') : '', color);
      else {
        view.width = work.width; view.height = work.height;
        view.getContext('2d')!.drawImage(work, 0, 0);
      }
      if (live) return; // 영상은 Make Video를 눌렀을 때 만듦
      const t = sticker ? 'image/png' : 'image/jpeg', name = `zone5-${w.date}${sticker ? '-sticker.png' : '.jpg'}`;
      prepT = setTimeout(() => view.toBlob((b) => { if (alive && b) ready.current = { file: new File([b], name, { type: t }), key: name }; }, t, 0.92), 250);
    });
    return () => { alive = false; clearTimeout(prepT); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w?.id, w?.result, src, o, st, tplNow, meta, H, sticker, overlay, live, preset, color, zoom, pan, tone, ts]);

  // 템플릿 고르기용 작은 미리보기 (사진·글자색·비율이 바뀔 때만 다시 그림)
  useEffect(() => {
    if (!w || overlay) return;
    let alive = true;
    const t = setTimeout(async () => {
      const big = document.createElement('canvas'), small = document.createElement('canvas');
      const look: Look = { H: sticker ? 1350 : H, sticker: false, color, zoom, ox: pan.x, oy: pan.y, tone, ts };
      const out: Record<string, string> = {};
      for (const t of tplList) {
        if (!alive) return;
        await draw(big, w, sticker ? null : src, o, st, t.k, look, meta);
        small.width = 132; small.height = Math.round(132 * big.height / big.width);
        small.getContext('2d')!.drawImage(big, 0, 0, small.width, small.height);
        out[t.k] = small.toDataURL('image/jpeg', 0.7);
      }
      if (alive) setThumbs(out);
    }, 300);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w?.id, w?.result, src, o, st, meta, H, sticker, overlay, color, tone, ts, hasSplits]);

  const resetPhoto = () => { setZoom(1); setPan({ x: 0, y: 0 }); setTone(0); };
  const onPhoto = (f: File) => {
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => { setImg(im); setClip(null); resetPhoto(); if (sticker) setMode('overlay'); };
    im.src = url;
  };

  const onVideo = async (f: File) => {
    if (!canMakeVideo()) { toast(VIDEO_MSG.unsupported); return; }
    setOpening(true);
    try {
      const c = await openClip(f);
      setClip(c); setImg(null); resetPhoto();
      setCut({ start: 0, len: Math.min(MAX_SEC, c.dur) });
    } catch (e) { toast(videoErr(e)); } finally { setOpening(false); }
  };
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.url); }, [made]);
  useEffect(() => () => abort.current?.abort(), []); // 만드는 중에 화면을 나가면 멈춤
  const cutEnd = clip ? Math.min(clip.dur, cut.start + cut.len) : 0;
  const makeClip = async () => {
    const view = viewRef.current;
    if (!clip || !view || !w || abort.current) return;
    const layer = document.createElement('canvas');
    layer.width = view.width; layer.height = view.height; layer.getContext('2d')!.drawImage(view, 0, 0);
    const ac = new AbortController(); abort.current = ac;
    setMaking(0);
    try {
      const r = await makeVideo({
        file: clip.file, layer, bw, sound, start: cut.start, end: cutEnd, name: `zone5-${w.date}.mp4`, signal: ac.signal,
        place: (s) => place(s, H, zoom, pan.x, pan.y),
        onProgress: (p) => { if (!ac.signal.aborted) setMaking(p); }
      });
      setMade({ file: r.file, url: URL.createObjectURL(r.file) });
      if (r.mute) toast('이 영상의 소리는 읽을 수 없어서 소리 없이 만들었어요');
    } catch (e) {
      if ((e as { code?: VideoError })?.code !== 'canceled') { console.error(e); toast((e as { code?: VideoError })?.code ? videoErr(e) : '영상을 만들지 못했어요. 길이를 줄여 다시 해 주세요'); }
    } finally { abort.current = null; setMaking(null); }
  };
  const shareMade = async () => {
    if (!made) return;
    if (!navigator.canShare?.({ files: [made.file] })) { toast('여기서는 바로 공유가 안 돼요. 저장한 뒤 인스타에서 골라 주세요'); return; }
    try { await navigator.share({ files: [made.file] }); } catch (e) {
      if ((e as Error)?.name !== 'AbortError') toast('바로 공유가 막혔어요. 저장한 뒤 인스타에서 골라 주세요');
    }
  };
  const saveMade = async () => {
    if (!made) return;
    if (isIOS) { await shareMade(); return; } // 아이폰은 공유 시트의 '비디오 저장'
    const again = downloads > 0;
    anchorDownload(made.file); setHelp(again);
    if (!again) toast('영상을 저장했어요');
  };
  const closeMade = () => { setMade(null); setHelp(false); };

  // 미리보기를 끌면 사진 이동, 두 손가락으로 벌리면 확대
  const clampPan = (x: number, y: number, z = zoom) => { if (!src) return { x: 0, y: 0 }; const p = place(src, H, z, x, y); return { x: p.cx, y: p.cy }; };
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!src || sticker) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) { const [a, b] = [...pointers.current.values()]; pinch.current = { d: Math.hypot(a.x - b.x, a.y - b.y), z: zoom }; }
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !src) return;
    const scale = W / e.currentTarget.getBoundingClientRect().width;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size >= 2 && pinch.current) {
      const [a, b] = [...pointers.current.values()];
      const z = Math.max(1, Math.min(4, pinch.current.z * Math.hypot(a.x - b.x, a.y - b.y) / pinch.current.d));
      setZoom(z); setPan((p) => clampPan(p.x, p.y, z));
    } else if (pointers.current.size === 1) {
      const dx = (e.clientX - prev.x) * scale, dy = (e.clientY - prev.y) * scale;
      setPan((p) => clampPan(p.x + dx, p.y + dy));
    }
  };
  const onUp = (e: React.PointerEvent<HTMLCanvasElement>) => { pointers.current.delete(e.pointerId); if (pointers.current.size < 2) pinch.current = null; };

  const type = sticker ? 'image/png' : 'image/jpeg';
  const blob = () => new Promise<Blob>((res, rej) => viewRef.current!.toBlob((b) => (b ? res(b) : rej(new Error('toBlob'))), type, 0.92));
  const fileName = () => `zone5-${w!.date}${sticker ? '-sticker.png' : '.jpg'}`;
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const mobile = isIOS || /Android/i.test(navigator.userAgent);
  // 미리 만들어 둔 파일이 있으면 기다리지 않고 바로 씀
  const getFile = async () => (ready.current?.key === fileName() ? ready.current.file : new File([await blob()], fileName(), { type }));
  // 어떤 방법도 막혔을 때: 카드를 크게 띄워 길게 눌러 저장
  const openSaveView = (f: Blob) => setSaveUrl(URL.createObjectURL(f));
  const closeSaveView = () => { setSaveUrl(null); setHelp(false); };
  const shareFile = async (file: File) => {
    if (!navigator.canShare?.({ files: [file] })) return false;
    try { await navigator.share({ files: [file] }); } catch (e) {
      if ((e as Error)?.name !== 'AbortError') openSaveView(file); // 취소가 아닌 실패면 길게 눌러 저장으로
    }
    return true;
  };
  const anchorDownload = (file: File) => {
    downloads++;
    const url = URL.createObjectURL(file);
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.rel = 'noopener';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const share = async () => {
    let file: File;
    try { file = await getFile(); } catch { toast('이미지를 만들지 못했어요. 사진을 바꿔 다시 해 주세요'); return; }
    if (!(await shareFile(file))) openSaveView(file);
  };
  const download = async () => {
    let file: File;
    try { file = await getFile(); } catch { toast('이미지를 만들지 못했어요. 사진을 바꿔 다시 해 주세요'); return; }
    // 아이폰은 다운로드가 사진 앱으로 안 가서 공유 시트의 '이미지 저장'을 씀
    if (isIOS) { if (!(await shareFile(file))) openSaveView(file); return; }
    const again = downloads > 0;
    anchorDownload(file);
    setHelp(again && !isIOS); // 두 번째부터는 막혔을 수 있으니 허용 방법을 바로 보여 줌
    if (mobile || again) openSaveView(file); // 안드로이드: 저장 확인 + 다운로드가 막혀 있어도 길게 눌러 저장 가능
    else toast('이미지를 저장했어요');
  };
  const copySticker = async () => {
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') throw new Error('no clipboard');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob() })]);
      toast('복사했어요. 인스타 스토리 글자 칸을 길게 눌러 붙여넣기');
    } catch {
      await download();
      toast('복사가 안 되는 브라우저라 저장했어요. 인스타 스토리 스티커 → 사진에서 골라 주세요');
    }
  };

  useEffect(() => () => { if (saveUrl) URL.revokeObjectURL(saveUrl); }, [saveUrl]);

  if (!ws) return <main className="screen" />;
  if (!w) return <main className="screen"><h1 className="h1">Share Card</h1><div className="empty">공유할 기록이 아직 없어요.<a href="#/record" className="btn btn-primary" style={{ width: '100%' }}>운동 기록하기</a></div></main>;

  const checker = 'repeating-conic-gradient(#1c1c1c 0% 25%, #111 0% 50%) 0 0 / 20px 20px';

  return (
    <main className="screen">
      <div className="between">
        <h1 className="h1">Share Card</h1>
        <span className="small muted">{labelDate(w.date)}</span>
      </div>
      {sorted.length > 1 && (
        <div className="chips" style={{ flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 2 }}>
          {(sorted.slice(0, 8).some((x) => x.id === w.id) ? sorted.slice(0, 8) : [w, ...sorted.slice(0, 7)]).map((x) => <button key={x.id} type="button" className="chip" style={{ whiteSpace: 'nowrap' }} aria-pressed={x.id === w.id} ref={x.id === w.id ? (el) => { el?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } : undefined} onClick={() => go('share?id=' + x.id)}>{wodName(x)}</button>)}
        </div>
      )}
      <div className="seg" role="group" aria-label="만들 것">
        {MODES.map((m) => <button key={m.k} type="button" aria-pressed={mode === m.k} onClick={() => setMode(m.k)}>{m.label}</button>)}
      </div>
      {!sticker && (
        <div className="seg" role="group" aria-label="비율">
          {RATIOS.map((r) => <button key={r.k} type="button" aria-pressed={ratio === r.k} onClick={() => { setRatio(r.k); setPan({ x: 0, y: 0 }); }}>{r.label}</button>)}
        </div>
      )}

      <div style={{ width: '100%', maxWidth: sticker ? 320 : ratio === '9:16' ? 300 : 340, alignSelf: 'center', borderRadius: 14, overflow: 'hidden', border: '1px solid var(--line2)', background: sticker ? checker : '#111', padding: sticker ? 16 : 0, boxSizing: 'border-box', position: 'relative' }}>
        {live && clip && src && (() => {
          const p = place(src, H, zoom, pan.x, pan.y), pc = (n: number, of: number) => `${(n / of) * 100}%`;
          return <ClipView clip={clip} start={cut.start} end={cutEnd} bw={bw} paused={making !== null || !!made} box={{ left: pc(p.x, W), top: pc(p.y, H), width: pc(p.dw, W), height: pc(p.dh, H) }} />;
        })()}
        <canvas
          ref={viewRef}
          aria-label="공유 카드 미리보기"
          onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
          style={{ position: 'relative', width: '100%', height: 'auto', display: 'block', touchAction: src && !sticker ? 'none' : 'auto', cursor: src && !sticker ? 'grab' : 'default' }}
        />
      </div>

      {overlay ? (
        <section className="col" style={{ gap: 6 }}>
          <span className="small muted">Layout · {PRESET_COUNT}</span>
          <div role="group" aria-label="레이아웃" style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 8 }}>
            {PRESET_ICONS.map((icon, i) => (
              <button key={i} type="button" aria-label={`레이아웃 ${i + 1}`} aria-pressed={preset === i} onClick={() => setPreset(i)}
                style={{ aspectRatio: '3 / 4', padding: 0, borderRadius: 6, background: preset === i ? '#1a0a0d' : '#0b0a09', border: `1.5px solid ${preset === i ? BURG_TEXT : '#3a3734'}`, position: 'relative' }}>
                <svg viewBox="0 0 30 37" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}>
                  {icon.map(([x, y, w2, h2, c], j) => <rect key={j} x={x} y={y} width={w2} height={h2} fill={c || OFF} />)}
                </svg>
              </button>
            ))}
          </div>
        </section>
      ) : (
      <section className="col" style={{ gap: 6 }}>
        <div className="between"><span className="small muted">Template · {tplList.length}</span><span className="small muted">{TPLS.find((t) => t.k === tplNow)?.hint}</span></div>
        <div role="group" aria-label="템플릿" style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4, scrollSnapType: 'x proximity' }}>
          {tplList.map((t) => (
            <button key={t.k} type="button" aria-pressed={tplNow === t.k} onClick={() => setTpl(t.k)}
              style={{ flexShrink: 0, width: 76, padding: 0, background: 'none', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, scrollSnapAlign: 'start', color: tplNow === t.k ? 'var(--text)' : 'var(--muted)' }}>
              <span style={{ width: 76, aspectRatio: sticker ? '4 / 5' : `${W} / ${H}`, borderRadius: 8, overflow: 'hidden', background: '#111', border: tplNow === t.k ? '2px solid var(--text)' : '1px solid var(--line2)', boxSizing: 'border-box', display: 'block' }}>
                {thumbs[t.k] && <img src={thumbs[t.k]} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />}
              </span>
              <span style={{ fontSize: 12, fontWeight: 600 }}>{t.label}</span>
            </button>
          ))}
        </div>
      </section>
      )}
      {sticker ? (
        <span className="small muted">배경 없는 스티커예요. 인스타 스토리에서 내 사진을 고른 뒤 ① 복사했으면 글자 칸을 길게 눌러 붙여넣기, ② 저장했으면 스티커 → 사진에서 골라요.</span>
      ) : (
        <>
          <div className="grid2">
            <button type="button" className="btn" onClick={() => camRef.current?.click()}>Camera</button>
            <button type="button" className="btn" onClick={() => fileRef.current?.click()}>{img ? 'Change Photo' : 'Gallery'}</button>
            <button type="button" className="btn" disabled={opening} onClick={() => vidRef.current?.click()}>{opening ? 'Loading…' : clip ? 'Change Video' : 'Video'}</button>
            <button type="button" className="btn" disabled={!img && !clip} onClick={() => { setImg(null); setClip(null); resetPhoto(); }}>Remove</button>
          </div>
          {clip && (
            <section className="col" style={{ gap: 10 }}>
              <div className="between"><span className="small muted">영상 구간 (최대 {MAX_SEC}초)</span><span className="small num">{hms(cut.start)} – {hms(cutEnd)}</span></div>
              {clip.dur > 2 && <>
                <label className="label">시작
                  <input type="range" min={0} max={Math.max(0, clip.dur - 1)} step={0.1} value={cut.start} onChange={(e) => setCut({ ...cut, start: +e.target.value })} style={{ minHeight: 28, padding: 0, accentColor: BURGUNDY }} />
                </label>
                <label className="label">길이 {Math.round(cutEnd - cut.start)}초
                  <input type="range" min={1} max={Math.min(MAX_SEC, clip.dur)} step={0.1} value={cut.len} onChange={(e) => setCut({ ...cut, len: +e.target.value })} style={{ minHeight: 28, padding: 0, accentColor: BURGUNDY }} />
                </label>
              </>}
              <div className="chips"><button type="button" className="chip" aria-pressed={sound} onClick={() => setSound(!sound)}>영상 소리 넣기</button></div>
            </section>
          )}
          {(img || clip) && (
            <section className="col" style={{ gap: 10 }}>
              <span className="small muted">미리보기를 끌어서 위치를, 두 손가락으로 크기를 맞춰요.</span>
              <label className="label">크기
                <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => { const z = +e.target.value; setZoom(z); setPan((p) => clampPan(p.x, p.y, z)); }} style={{ minHeight: 28, padding: 0, accentColor: BURGUNDY }} />
              </label>
              <label className="label">{!overlay && color === 'black' ? `${clip ? '영상' : '사진'} 밝게` : `${clip ? '영상' : '사진'} 어둡게`}
                <input type="range" min={0} max={0.7} step={0.01} value={tone} onChange={(e) => setTone(+e.target.value)} style={{ minHeight: 28, padding: 0, accentColor: BURGUNDY }} />
              </label>
              <div className="chips">
                <button type="button" className="chip" aria-pressed={bw} onClick={() => setBw(!bw)}>흑백</button>
                <button type="button" className="chip" onClick={resetPhoto}>처음대로</button>
              </div>
            </section>
          )}
        </>
      )}
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} />
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} />

      <input ref={vidRef} type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void onVideo(f); e.target.value = ''; }} />

      <label className="label">글씨 크기 {Math.round(ts * 100)}%
        <div className="row" style={{ gap: 8 }}>
          <button type="button" className="chip" aria-label="글씨 작게" onClick={() => setTs((v) => Math.max(0.6, +(v - 0.1).toFixed(2)))}>−</button>
          <input type="range" min={0.6} max={1.5} step={0.01} value={ts} onChange={(e) => setTs(+e.target.value)} style={{ minHeight: 28, padding: 0, accentColor: BURGUNDY, flex: 1 }} />
          <button type="button" className="chip" aria-label="글씨 크게" onClick={() => setTs((v) => Math.min(1.5, +(v + 0.1).toFixed(2)))}>+</button>
        </div>
      </label>
      {!overlay && <div className="between">
        <span className="small muted">글자 색</span>
        <div className="row" style={{ gap: 10 }}>
          {COLORS.map((c) => (
            <button key={c.k} type="button" aria-label={c.label} aria-pressed={color === c.k} onClick={() => setColor(c.k)}
              style={{ width: 36, height: 36, borderRadius: 999, background: c.sw, border: color === c.k ? '3px solid var(--text)' : '1px solid var(--line2)', outline: color === c.k ? '2px solid #000' : 'none', outlineOffset: -5 }} />
          ))}
        </div>
      </div>}
      {!overlay && <section className="col" style={{ gap: 8 }}>
        <span className="small muted">기본은 WOD 내용과 기록. 더 넣거나 뺄 것만 골라요.</span>
        <div className="chips">{OPTS.filter((x) => x.k !== 'pr' || w.pr).map((x) => <button key={x.k} type="button" className="chip" aria-pressed={o[x.k]} onClick={() => setO({ ...o, [x.k]: !o[x.k] })}>{x.label}</button>)}</div>
      </section>}
      {sticker ? (
        <>
          <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={copySticker}>Copy Sticker</button>
          <div className="grid2">
            <button type="button" className="btn" onClick={() => download()}>Save Image</button>
            <button type="button" className="btn" onClick={share}>Other Apps</button>
          </div>
        </>
      ) : clip ? (
        <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={() => void makeClip()}>Make Video</button>
      ) : (
        <>
          <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={share}>Share to Instagram</button>
          <button type="button" className="btn btn-ghost" onClick={() => download()}>Save Image</button>
        </>
      )}
      {(making !== null || made) && (
        <div role="dialog" aria-modal="true" aria-label="공유 영상" style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.94)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: help ? 'flex-start' : 'center', gap: 16, padding: '24px 16px', overflowY: 'auto' }}>
          {made ? (
            <>
              <video src={made.url} controls playsInline autoPlay muted loop style={{ maxWidth: '100%', maxHeight: help ? '34vh' : '62vh', flexShrink: 0, borderRadius: 10 }} />
              {help && <DownloadHelp video />}
              <div className="col" style={{ width: '100%', maxWidth: 420, gap: 8, flexShrink: 0 }}>
                <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={() => void shareMade()}>Share to Instagram</button>
                <div className="grid2">
                  <button type="button" className="btn" onClick={() => void saveMade()}>Save Video</button>
                  <button type="button" className="btn" onClick={closeMade}>Close</button>
                </div>
              </div>
            </>
          ) : (
            <>
              <span className="num" role="status" style={{ fontSize: 64, fontWeight: 200 }}>{Math.round((making || 0) * 100)}%</span>
              <div style={{ width: '100%', maxWidth: 280, height: 3, background: 'var(--line2)', borderRadius: 3, overflow: 'hidden' }}><div style={{ width: `${(making || 0) * 100}%`, height: '100%', background: 'var(--accent)' }} /></div>
              <p className="small muted" style={{ textAlign: 'center', margin: 0, lineHeight: 1.5 }}>영상에 기록을 얹고 있어요.<br />끝날 때까지 이 화면을 켜 두세요.</p>
              <button type="button" className="btn btn-ghost" onClick={() => abort.current?.abort()}>Cancel</button>
            </>
          )}
        </div>
      )}
      {saveUrl && (
        <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.94)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: help ? 'flex-start' : 'center', gap: 14, padding: '24px 16px', overflowY: 'auto' }}>
          <img src={saveUrl} alt="공유 카드" style={{ maxWidth: '100%', maxHeight: help ? '34vh' : '62vh', flexShrink: 0, borderRadius: 10, background: checker, WebkitTouchCallout: 'default', userSelect: 'auto' } as React.CSSProperties} />
          <p className="small" style={{ textAlign: 'center', margin: 0, lineHeight: 1.5 }}>
            {isIOS ? <>이미지를 <b>길게 눌러</b> ‘사진 앱에 저장’을 눌러요.</> : <>저장했어요. 갤러리에 안 보이면<br />이미지를 <b>길게 눌러</b> ‘이미지 다운로드’를 눌러요.</>}
          </p>
          {help && <DownloadHelp />}
          {!help && !isIOS && <button type="button" className="btn btn-ghost" style={{ minHeight: 36 }} onClick={() => setHelp(true)}>저장이 안 됐어요</button>}
          <div className="grid2" style={{ width: '100%', maxWidth: 420, flexShrink: 0 }}>
            <button type="button" className="btn" onClick={() => { void getFile().then((f) => { if (isIOS) void shareFile(f); else anchorDownload(f); }); }}>{isIOS ? '공유 시트로 저장' : '다시 다운로드'}</button>
            <button type="button" className="btn btn-primary" onClick={closeSaveView}>Close</button>
          </div>
        </div>
      )}
    </main>
  );
}
