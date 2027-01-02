// 공유카드 영상: 고른 영상 위에 기록(투명 캔버스)을 얹어 MP4로 만든다.
// 서버 없이 휴대폰 안에서만 처리 (WebCodecs + mediabunny). 영상은 어디로도 전송되지 않음. 2027-01-02 Jay 요청.

/** 인스타 스토리 한 칸이 60초라 그 이상은 잘라서 씀 */
export const MAX_SEC = 60;
// 크롬은 50MB가 넘는 파일을 다른 앱으로 공유하지 못해서 그 아래로 맞춤
const MAX_BYTES = 44 * 1024 * 1024;
const FPS = 30;

export interface Clip { file: File; url: string; poster: HTMLCanvasElement; dur: number }
export type VideoError = 'unsupported' | 'codec' | 'canceled';
const fail = (code: VideoError) => Object.assign(new Error(code), { code });

export const canMakeVideo = () => typeof VideoEncoder !== 'undefined' && typeof VideoDecoder !== 'undefined';

/** 영상을 열어 길이와 첫 장면을 읽음. 못 여는 형식이면 에러 */
export async function openClip(file: File): Promise<Clip> {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  const wait = (ev: string) => new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(fail('codec')), 15000);
    v.addEventListener(ev, () => { clearTimeout(t); res(); }, { once: true });
    v.addEventListener('error', () => { clearTimeout(t); rej(fail('codec')); }, { once: true });
  });
  try {
    const loaded = wait('loadeddata');
    v.src = url; v.load();
    await loaded;
    if (!v.videoWidth) throw fail('codec'); // 소리만 나오고 화면은 못 읽는 영상
    let dur = v.duration;
    if (!Number.isFinite(dur)) { // 길이가 안 적힌 영상
      const { ALL_FORMATS, BlobSource, Input } = await import('mediabunny');
      const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
      try { dur = await input.computeDuration(); } finally { input.dispose(); }
    }
    const seeked = wait('seeked');
    v.currentTime = Math.min(0.1, dur / 2);
    await seeked;
    const s = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight));
    const poster = document.createElement('canvas');
    poster.width = Math.round(v.videoWidth * s); poster.height = Math.round(v.videoHeight * s);
    poster.getContext('2d')!.drawImage(v, 0, 0, poster.width, poster.height);
    return { file, url, poster, dur };
  } catch (e) {
    URL.revokeObjectURL(url);
    throw e;
  } finally { v.removeAttribute('src'); v.load(); }
}

export interface MakeOptions {
  file: File;
  layer: HTMLCanvasElement; // 영상 위에 얹을 그림 (투명 배경). 이 크기가 결과 영상 크기
  place: (src: { width: number; height: number }) => { x: number; y: number; dw: number; dh: number };
  bw: boolean;
  sound: boolean;
  start: number;
  end: number;
  name: string;
  signal: AbortSignal;
  onProgress: (p: number) => void;
}

/** 영상 + 기록 → MP4. mute가 true면 소리를 넣고 싶었지만 못 넣은 것 */
export async function makeVideo(o: MakeOptions): Promise<{ file: File; mute: boolean }> {
  if (!canMakeVideo()) throw fail('unsupported');
  const mb = await import('mediabunny');
  const W = o.layer.width, H = o.layer.height;
  const bitrate = Math.round(Math.min(8e6, (MAX_BYTES * 8) / Math.max(1, o.end - o.start) - 160e3));
  // 1080으로 못 만드는 휴대폰은 720으로
  let scale = 0;
  for (const s of [1, 2 / 3]) {
    if (await mb.canEncodeVideo('avc', { width: even(W * s), height: even(H * s), bitrate })) { scale = s; break; }
  }
  if (!scale) throw fail('unsupported');
  const w = even(W * scale), h = even(H * scale);
  if (o.sound && !(await mb.canEncodeAudio('aac'))) {
    const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
    registerAacEncoder();
  }

  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const input = new mb.Input({ formats: mb.ALL_FORMATS, source: new mb.BlobSource(o.file) });
  const target = new mb.BufferTarget();
  const lock = await navigator.wakeLock?.request('screen').catch(() => null); // 만드는 동안 화면이 꺼지지 않게
  let onAbort: (() => void) | undefined;
  try {
    const conv = await mb.Conversion.init({
      input,
      output: new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }), target }),
      tracks: 'primary',
      trim: { start: o.start, end: o.end },
      tags: {}, // 촬영 위치 같은 원본 정보는 넣지 않음
      showWarnings: false,
      video: {
        codec: 'avc', bitrate, frameRate: FPS, forceTranscode: true, allowTransformationMetadata: false,
        processedWidth: w, processedHeight: h,
        process: (sample) => {
          const p = o.place({ width: sample.displayWidth, height: sample.displayHeight });
          ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
          sample.draw(ctx, p.x * scale, p.y * scale, p.dw * scale, p.dh * scale);
          if (o.bw) { // ctx.filter는 사파리에 없어서 합성 모드로 흑백
            ctx.globalCompositeOperation = 'saturation'; ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
            ctx.globalCompositeOperation = 'source-over';
          }
          ctx.drawImage(o.layer, 0, 0, w, h);
          return canvas;
        }
      },
      audio: o.sound ? { codec: 'aac', bitrate: 128e3 } : { discard: true }
    });
    if (!conv.isValid || !conv.utilizedTracks.some((t) => t.type === 'video')) throw fail('codec');
    const mute = o.sound && conv.discardedTracks.some((d) => d.track.type === 'audio');
    onAbort = () => { void conv.cancel(); };
    if (o.signal.aborted) throw fail('canceled');
    o.signal.addEventListener('abort', onAbort);
    conv.onProgress = o.onProgress;
    try { await conv.execute(); } catch (e) { throw o.signal.aborted ? fail('canceled') : e; }
    return { file: new File([target.buffer!], o.name, { type: 'video/mp4' }), mute };
  } finally {
    if (onAbort) o.signal.removeEventListener('abort', onAbort);
    input.dispose();
    void lock?.release().catch(() => {});
  }
}

const even = (n: number) => Math.round(n / 2) * 2;
