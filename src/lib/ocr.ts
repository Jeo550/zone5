// 화이트보드 사진에서 글자 읽기 (서버 없이 폰 안에서, tesseract.js)
// 처음 한 번은 한글·영어 글자 데이터를 내려받아서 느리고, 그다음부터는 브라우저에 저장된 걸 써요.

// 사진을 흑백으로 바꾸고 대비를 올린다. 칠판(어두운 바탕)이면 색을 뒤집는다.
async function prep(file: File): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(file);
  const max = 2000;
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * s), h = Math.round(bmp.height * s);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, w, h);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const g = new Uint8ClampedArray(w * h);
  let sum = 0;
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    g[j] = v; sum += v;
  }
  const dark = sum / g.length < 110;
  // 하위 5%, 상위 5%로 대비 늘리기
  const hist = new Array(256).fill(0);
  for (const v of g) hist[v]++;
  let lo = 0, hi = 255, acc = 0;
  const cut = g.length * 0.05;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > cut) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > cut) { hi = i; break; } }
  const span = Math.max(1, hi - lo);
  for (let i = 0, j = 0; i < d.length; i += 4, j++) {
    let v = ((g[j] - lo) / span) * 255;
    if (dark) v = 255 - v;
    v = Math.max(0, Math.min(255, v));
    d[i] = d[i + 1] = d[i + 2] = v;
  }
  ctx.putImageData(img, 0, 0);
  bmp.close();
  return c;
}

export async function readWodPhoto(file: File, onProgress: (p: number, msg: string) => void): Promise<string> {
  onProgress(0, '사진 준비 중');
  const canvas = await prep(file);
  onProgress(0.05, '글자 읽는 도구 불러오는 중 (처음 한 번은 조금 걸려요)');
  const { createWorker } = await import('tesseract.js');
  // 인터넷이 끊겨 도구를 못 받으면 멈춰 있지 않게, 진행이 없으면 끝낸다
  let last = Date.now();
  let worker: Awaited<ReturnType<typeof createWorker>> | null = null;
  const run = (async () => {
    worker = await createWorker(['kor', 'eng'], 1, {
      logger: (m: { status: string; progress: number }) => {
        last = Date.now();
        if (m.status === 'recognizing text') onProgress(0.3 + m.progress * 0.7, '글자 읽는 중');
        else onProgress(0.05 + (m.progress || 0) * 0.25, '글자 데이터 준비 중 (처음 한 번은 조금 걸려요)');
      },
      errorHandler: () => undefined
    });
    last = Date.now();
    await worker.setParameters({ preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(canvas);
    return data.text;
  })();
  const stall = new Promise<never>((_, rej) => {
    const t = setInterval(() => { if (Date.now() - last > 45000) { clearInterval(t); rej(new Error('stall')); } }, 2000);
    run.finally(() => clearInterval(t)).catch(() => undefined);
  });
  try {
    const text = await Promise.race([run, stall]);
    return text
      .split('\n')
      .map((l) => l.replace(/[|_~]+/g, ' ').replace(/\s{2,}/g, ' ').trim())
      .filter((l) => l.length > 1)
      .join('\n');
  } finally {
    const w = worker as { terminate: () => Promise<unknown> } | null;
    if (w) w.terminate().catch(() => undefined);
  }
}
