import { useEffect, useRef, useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession, go } from '../App';
import { displayResult, labelDate, moveText, musclesOf, streak } from '../lib/util';

const W = 1080, H = 1920;
const WHITE = '#EDEBE7';
const BURGUNDY = '#7A1F2B';
const hasHangul = (s: string) => /[가-힣ㄱ-ㅎ]/.test(s);
const fontFor = (s: string, px: number) => (hasHangul(s) ? `900 ${px}px "Noto Sans KR"` : `400 ${px}px Anton, "Noto Sans KR"`);

type Opt = 'pr' | 'moves' | 'muscles' | 'streak' | 'date' | 'logo';
const OPTS: { k: Opt; label: string }[] = [
  { k: 'pr', label: 'PR 표시' }, { k: 'moves', label: '동작·무게' }, { k: 'muscles', label: '쓴 근육' },
  { k: 'streak', label: '연속 기록' }, { k: 'date', label: '날짜' }, { k: 'logo', label: 'ZONE5 로고' }
];

function fit(ctx: CanvasRenderingContext2D, text: string, max: number, start: number, min: number): number {
  let px = start;
  while (px > min) { ctx.font = fontFor(text, px); if (ctx.measureText(text).width <= max) break; px -= 6; }
  return px;
}

async function draw(canvas: HTMLCanvasElement, w: Workout, img: HTMLImageElement | null, o: Record<Opt, boolean>, st: number) {
  const txt = [w.name, w.format, w.result, w.date, 'ZONE5PR', '연속일 · lb', ...w.moves.map(moveText), musclesOf(w).join('')].join('').toUpperCase();
  await Promise.all(['400 100px Anton', '900 100px "Noto Sans KR"', '400 40px "Noto Sans KR"', '700 40px "Space Grotesk"'].map((f) => document.fonts.load(f, txt).catch(() => null)));
  const ctx = canvas.getContext('2d')!;
  canvas.width = W; canvas.height = H;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  if (img) {
    const s = Math.max(W / img.naturalWidth, H / img.naturalHeight);
    const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
    ctx.drawImage(img, (W - iw) / 2, (H - ih) / 2, iw, ih);
  } else {
    const g = ctx.createRadialGradient(W * 0.8, H * 0.15, 0, W * 0.8, H * 0.15, H * 0.9);
    g.addColorStop(0, '#2a0b10'); g.addColorStop(1, '#000');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  // 글씨가 잘 보이게 아래쪽과 위쪽을 살짝 어둡게
  const bottom = ctx.createLinearGradient(0, H * 0.4, 0, H);
  bottom.addColorStop(0, 'rgba(0,0,0,0)'); bottom.addColorStop(1, 'rgba(0,0,0,0.78)');
  ctx.fillStyle = bottom; ctx.fillRect(0, 0, W, H);
  const top = ctx.createLinearGradient(0, 0, 0, 320);
  top.addColorStop(0, 'rgba(0,0,0,0.45)'); top.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = top; ctx.fillRect(0, 0, W, 320);

  const X = 80, maxW = W - 160;
  ctx.fillStyle = WHITE; ctx.textBaseline = 'alphabetic';

  if (o.logo) {
    ctx.save();
    ctx.translate(X, 150); ctx.transform(1, 0, -0.176, 1, 0, 0); // 로고처럼 10도 기울임
    ctx.font = '400 56px Anton'; ctx.textAlign = 'left';
    ctx.fillText('ZONE', 0, 0);
    const zw = ctx.measureText('ZONE').width;
    ctx.fillStyle = '#7A1F2B'; ctx.fillText('5', zw, 0);
    ctx.restore(); ctx.fillStyle = WHITE;
  }
  if (o.date) {
    ctx.font = '700 36px "Space Grotesk", "Noto Sans KR"'; ctx.textAlign = 'right';
    ctx.fillText(w.date.replace(/-/g, '.'), W - X, 146); ctx.textAlign = 'left';
  }

  let y = H - 150;
  const extras: string[] = [];
  if (o.moves && w.moves.length) extras.push(...w.moves.slice(0, 5).map(moveText));
  if (o.muscles) { const ms = musclesOf(w); if (ms.length) extras.push(ms.join(' · ')); }
  if (o.streak && st > 1) extras.push(`${st}일 연속`);
  ctx.font = '400 38px "Noto Sans KR"';
  for (let i = extras.length - 1; i >= 0; i--) { ctx.globalAlpha = 0.85; ctx.fillText(extras[i], X, y); y -= 58; }
  ctx.globalAlpha = 1;
  if (extras.length) y -= 30;

  const res = displayResult(w.format, w.result) || w.format.toUpperCase();
  const rpx = fit(ctx, res, maxW, 320, 120);
  ctx.font = fontFor(res, rpx); ctx.fillText(res, X - 6, y);
  y -= rpx * 0.95;

  const nm = (w.name || w.format).toUpperCase();
  const npx = fit(ctx, nm, maxW, 130, 60);
  ctx.font = fontFor(nm, npx); ctx.fillText(nm, X, y);
  y -= npx + 20;

  if (o.pr && w.pr) {
    ctx.font = '400 44px Anton';
    const tw = ctx.measureText('PR').width + 44;
    ctx.fillStyle = BURGUNDY; ctx.fillRect(X, y - 58, tw, 70);
    ctx.fillStyle = WHITE; ctx.fillText('PR', X + 22, y - 6);
  }
}

export function Share({ id }: { id: number }) {
  const { profile, toast } = useSession();
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], null as Workout[] | null);
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  const [o, setO] = useState<Record<Opt, boolean>>({ pr: true, moves: false, muscles: false, streak: false, date: false, logo: true });
  const [preview, setPreview] = useState('');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const sorted = ws ? [...ws].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)) : [];
  const w = sorted.find((x) => x.id === id) || sorted[0];
  const st = ws ? streak(ws) : 0;

  useEffect(() => {
    if (!w || !canvasRef.current) return;
    let alive = true;
    draw(canvasRef.current, w, img, o, st).then(() => { if (alive) setPreview(canvasRef.current!.toDataURL('image/jpeg', 0.8)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w?.id, w?.result, img, o, st]);

  const onPhoto = (f: File) => {
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => setImg(im);
    im.src = url;
  };

  const blob = () => new Promise<Blob>((res) => canvasRef.current!.toBlob((b) => res(b!), 'image/jpeg', 0.92));
  const fileName = () => `zone5-${w!.date}.jpg`;

  const share = async () => {
    const file = new File([await blob()], fileName(), { type: 'image/jpeg' });
    if (navigator.canShare?.({ files: [file] })) {
      try { await navigator.share({ files: [file] }); } catch { /* 취소 */ }
    } else { download(file); toast('이미지를 저장했어요. 인스타 스토리에서 올려 주세요'); }
  };
  const download = async (b?: Blob) => {
    const url = URL.createObjectURL(b || await blob());
    const a = document.createElement('a'); a.href = url; a.download = fileName(); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  if (!ws) return <main className="screen" />;
  if (!w) return <main className="screen"><h1 className="h1">공유</h1><div className="empty">공유할 기록이 아직 없어요.<a href="#/record" className="btn btn-primary" style={{ width: '100%' }}>운동 기록하기</a></div></main>;

  return (
    <main className="screen">
      <div className="between">
        <h1 className="h1">공유 카드</h1>
        <span className="small muted">{labelDate(w.date)}</span>
      </div>
      {sorted.length > 1 && (
        <div className="chips" style={{ flexWrap: 'nowrap', overflowX: 'auto', paddingBottom: 2 }}>
          {sorted.slice(0, 8).map((x) => <button key={x.id} type="button" className="chip" style={{ whiteSpace: 'nowrap' }} aria-pressed={x.id === w.id} onClick={() => go('share?id=' + x.id)}>{x.name}</button>)}
        </div>
      )}
      <canvas ref={canvasRef} hidden />
      <div style={{ position: 'relative', width: '100%', maxWidth: 300, alignSelf: 'center', aspectRatio: '9 / 16', borderRadius: 14, overflow: 'hidden', background: '#111', border: '1px solid var(--line2)' }}>
        {preview && <img src={preview} alt="공유 카드 미리보기" style={{ width: '100%', height: '100%', display: 'block' }} />}
      </div>
      <div className="grid2">
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>{img ? '사진 바꾸기' : '내 사진 넣기'}</button>
        <button type="button" className="btn" disabled={!img} onClick={() => setImg(null)}>사진 빼기</button>
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onPhoto(f); e.target.value = ''; }} />
      <section className="col" style={{ gap: 8 }}>
        <span className="small muted">기본은 WOD와 기록만. 더 넣고 싶은 것만 골라요.</span>
        <div className="chips">{OPTS.filter((x) => x.k !== 'pr' || w.pr).map((x) => <button key={x.k} type="button" className="chip" aria-pressed={o[x.k]} onClick={() => setO({ ...o, [x.k]: !o[x.k] })}>{x.label}</button>)}</div>
      </section>
      <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={share}>인스타에 공유하기</button>
      <button type="button" className="btn btn-ghost" onClick={() => download()}>이미지로 저장</button>
    </main>
  );
}
