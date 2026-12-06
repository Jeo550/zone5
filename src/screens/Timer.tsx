import { useEffect, useRef, useState } from 'react';
import { go } from '../App';

export type TimerMode = 'For Time' | 'AMRAP' | 'EMOM' | 'Tabata';
export interface TimerSetup { mode: TimerMode; cap?: number; minutes?: number; every?: number; rounds?: number; work?: number; rest?: number; name?: string; lines?: string[]; fromRecord?: boolean }
export const TIMER_SETUP_KEY = 'zone5-timer-setup';
export const TIMER_RESULT_KEY = 'zone5-timer-result';

const MODES: TimerMode[] = ['For Time', 'AMRAP', 'EMOM', 'Tabata'];
const PREP = 10; // 시작 전 준비 초

let audio: AudioContext | null = null;
function beep(freq = 880, ms = 160) {
  try {
    audio = audio || new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = freq; o.connect(g); g.connect(audio.destination);
    g.gain.setValueAtTime(0.25, audio.currentTime); g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + ms / 1000);
    o.start(); o.stop(audio.currentTime + ms / 1000);
  } catch { /* ignore */ }
  try { navigator.vibrate?.(ms); } catch { /* ignore */ }
}

const mmss = (s: number) => { s = Math.max(0, Math.floor(s)); const m = Math.floor(s / 60); return (m >= 60 ? Math.floor(m / 60) + ':' + String(m % 60).padStart(2, '0') : String(m)) + ':' + String(s % 60).padStart(2, '0'); };

function totalSec(c: TimerSetup): number | null {
  if (c.mode === 'For Time') return c.cap ? c.cap * 60 : null;
  if (c.mode === 'AMRAP') return (c.minutes || 12) * 60;
  if (c.mode === 'EMOM') return (c.every || 1) * 60 * (c.rounds || 10);
  return (c.rounds || 8) * ((c.work || 20) + (c.rest || 10));
}

function NumField({ label, value, onChange, unit }: { label: string; value?: number; onChange: (v: number | undefined) => void; unit: string }) {
  return <label className="label">{label}<span className="row" style={{ gap: 6 }}><input className="num" inputMode="numeric" value={value ?? ''} onChange={(e) => onChange(Number(e.target.value.replace(/\D/g, '')) || undefined)} style={{ fontSize: 20 }} /><span className="small muted">{unit}</span></span></label>;
}

export function Timer() {
  const [cfg, setCfg] = useState<TimerSetup>(() => {
    try { const s = JSON.parse(sessionStorage.getItem(TIMER_SETUP_KEY) || 'null'); if (s) return s; } catch { /* ignore */ }
    return { mode: 'For Time' };
  });
  const [start, setStart] = useState<number | null>(null); // 시작(준비 포함) 시각
  const [pausedAt, setPausedAt] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [rounds, setRounds] = useState(0);
  const [done, setDone] = useState<null | { sec: number; capped: boolean }>(null);
  const lastBeep = useRef(-1);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);

  const set = (p: Partial<TimerSetup>) => setCfg({ ...cfg, ...p });
  const total = totalSec(cfg);
  const elapsedAll = start ? ((pausedAt ?? now) - start) / 1000 : 0;
  const prep = PREP - elapsedAll;
  const t = Math.max(0, elapsedAll - PREP); // 운동 경과 초

  useEffect(() => {
    if (!start || pausedAt || done) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [start, pausedAt, done]);

  useEffect(() => () => { lock.current?.release().catch(() => null); }, []);

  // 소리와 종료 처리
  useEffect(() => {
    if (!start || done) return;
    const sec = Math.floor(elapsedAll);
    if (sec === lastBeep.current) return;
    lastBeep.current = sec;
    if (prep > 0 && prep <= 3) beep(660);
    if (sec === PREP) beep(1100, 400);
    if (prep > 0) return;
    if (cfg.mode === 'EMOM') { const iv = (cfg.every || 1) * 60; const into = t % iv; if (t > 1 && into < 1) beep(1100, 300); else if (iv - into <= 3) beep(660); }
    if (cfg.mode === 'Tabata') { const w = cfg.work || 20, r = cfg.rest || 10; const into = t % (w + r); if ((into < 1 && t > 1) || (into >= w && into < w + 1)) beep(into < 1 ? 1100 : 500, 300); }
    if (total && t >= total) { beep(1100, 800); finish(total, cfg.mode === 'For Time'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const begin = async () => {
    beep(440, 50);
    setStart(Date.now()); setNow(Date.now()); setRounds(0); setDone(null); lastBeep.current = -1;
    try { lock.current = await (navigator as unknown as { wakeLock?: { request: (t: string) => Promise<{ release: () => Promise<void> }> } }).wakeLock?.request('screen') ?? null; } catch { /* ignore */ }
  };
  const pause = () => { if (pausedAt) { setStart(start! + (Date.now() - pausedAt)); setPausedAt(null); setNow(Date.now()); } else setPausedAt(Date.now()); };
  const finish = (sec: number, capped = false) => { setDone({ sec, capped }); setPausedAt(Date.now()); lock.current?.release().catch(() => null); };
  const reset = () => { setStart(null); setPausedAt(null); setDone(null); };

  const toRecord = () => {
    if (!done) return;
    const r: Record<string, unknown> = { format: cfg.mode, name: cfg.name, durationMin: Math.max(1, Math.round(done.sec / 60)) };
    if (cfg.mode === 'For Time') { r.capMin = cfg.cap; if (done.capped) { r.capped = true; r.result = ''; } else r.result = mmss(done.sec); }
    if (cfg.mode === 'AMRAP') { r.capMin = cfg.minutes; r.result = rounds ? rounds + '+' : ''; }
    if (cfg.mode === 'EMOM') { r.sets = Math.min(cfg.rounds || 10, Math.floor(done.sec / ((cfg.every || 1) * 60))); r.every = cfg.every; r.result = String(r.sets); }
    if (cfg.mode === 'Tabata') { r.sets = cfg.rounds || 8; r.result = ''; }
    try { sessionStorage.setItem(TIMER_RESULT_KEY, JSON.stringify(r)); sessionStorage.removeItem(TIMER_SETUP_KEY); } catch { /* ignore */ }
    go(cfg.fromRecord ? 'record?resume=1' : 'record');
  };

  // ── 설정 화면
  if (!start) {
    return (
      <main className="screen">
        <div className="between"><h1 className="h1">Timer</h1>{cfg.fromRecord ? <button type="button" className="btn btn-ghost" style={{ minHeight: 36 }} onClick={() => go('record?resume=1')}>기록으로</button> : <button type="button" className="btn btn-ghost" style={{ minHeight: 36 }} onClick={() => (history.length > 1 ? history.back() : go('home'))}>Close</button>}</div>
        {cfg.name && <div className="card-accent col" style={{ gap: 2 }}><span style={{ fontWeight: 600 }}>{cfg.name}</span>{cfg.lines?.map((l, i) => <span key={i} className="small muted">{l}</span>)}</div>}
        <div className="seg" role="group" aria-label="타이머 종류">{MODES.map((m) => <button key={m} type="button" aria-pressed={cfg.mode === m} onClick={() => set({ mode: m })}>{m}</button>)}</div>
        <div className="card col" style={{ gap: 12 }}>
          {cfg.mode === 'For Time' && <><NumField label="타임캡 (없으면 비워 두기)" value={cfg.cap} onChange={(v) => set({ cap: v })} unit="분" /><span className="small muted">끝나면 '끝!'을 누르세요. 캡이 되면 자동으로 멈춰요.</span></>}
          {cfg.mode === 'AMRAP' && <><NumField label="시간" value={cfg.minutes ?? 12} onChange={(v) => set({ minutes: v })} unit="분" /><span className="small muted">라운드를 마칠 때마다 화면을 탭해서 세요.</span></>}
          {cfg.mode === 'EMOM' && <div className="grid2"><NumField label="매" value={cfg.every ?? 1} onChange={(v) => set({ every: v })} unit="분마다" /><NumField label="라운드" value={cfg.rounds ?? 10} onChange={(v) => set({ rounds: v })} unit="회" /></div>}
          {cfg.mode === 'Tabata' && <div className="grid3"><NumField label="운동" value={cfg.work ?? 20} onChange={(v) => set({ work: v })} unit="초" /><NumField label="휴식" value={cfg.rest ?? 10} onChange={(v) => set({ rest: v })} unit="초" /><NumField label="라운드" value={cfg.rounds ?? 8} onChange={(v) => set({ rounds: v })} unit="회" /></div>}
          {total && <span className="small">총 <b className="num">{mmss(total)}</b></span>}
        </div>
        <button type="button" className="btn btn-primary" style={{ minHeight: 64, fontSize: 18 }} onClick={begin}>시작 (10초 준비)</button>
      </main>
    );
  }

  // ── 실행 화면
  let big = mmss(t), sub = '', phaseColor = 'var(--text)';
  if (prep > 0) { big = String(Math.ceil(prep)); sub = '준비'; phaseColor = 'var(--accent-text)'; }
  else if (cfg.mode === 'For Time') sub = cfg.cap ? `캡 ${cfg.cap}:00 · 남은 ${mmss(cfg.cap * 60 - t)}` : 'For Time';
  else if (cfg.mode === 'AMRAP') { big = mmss((total || 0) - t); sub = `AMRAP ${cfg.minutes || 12}분 · ${rounds}라운드`; }
  else if (cfg.mode === 'EMOM') { const iv = (cfg.every || 1) * 60; big = mmss(iv - (t % iv)); sub = `라운드 ${Math.min(cfg.rounds || 10, Math.floor(t / iv) + 1)} / ${cfg.rounds || 10} · 전체 ${mmss(t)}`; }
  else { const w = cfg.work || 20, r = cfg.rest || 10, into = t % (w + r), work = into < w; big = String(Math.ceil(work ? w - into : w + r - into)); sub = `${work ? '운동' : '휴식'} · ${Math.min(cfg.rounds || 8, Math.floor(t / (w + r)) + 1)} / ${cfg.rounds || 8}`; phaseColor = work ? 'var(--text)' : 'var(--muted)'; }

  if (done) {
    return (
      <main className="screen" style={{ alignItems: 'center', textAlign: 'center' }}>
        <p className="small muted" style={{ margin: '40px 0 0' }}>{cfg.name || cfg.mode}</p>
        <p className="display" style={{ fontSize: 96, margin: 0 }}>{cfg.mode === 'For Time' && done.capped ? 'CAP' : cfg.mode === 'AMRAP' ? `${rounds}R` : mmss(done.sec)}</p>
        <p className="small muted" style={{ margin: 0 }}>{cfg.mode === 'For Time' && done.capped ? '캡까지 한 개수는 다음 화면에서 적어 주세요' : cfg.mode === 'AMRAP' ? '남은 개수(+)는 다음 화면에서 적어 주세요' : '수고했어요'}</p>
        <button type="button" className="btn btn-primary" style={{ width: '100%', minHeight: 56 }} onClick={toRecord}>기록에 넣기</button>
        <button type="button" className="btn btn-ghost" onClick={reset}>다시 하기</button>
      </main>
    );
  }

  return (
    <main className="screen" style={{ minHeight: '100dvh', paddingBottom: 140 }}>
      <button type="button" aria-label={cfg.mode === 'AMRAP' ? '라운드 하나 추가' : '타이머'} onClick={() => { if (cfg.mode === 'AMRAP' && prep <= 0 && !pausedAt) { setRounds(rounds + 1); beep(990, 80); } }}
        style={{ flex: 1, minHeight: '55dvh', background: 'transparent', border: 'none', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
        <span className="small muted">{cfg.name || cfg.mode}</span>
        <span className="display" style={{ fontSize: big.length > 5 ? 96 : 136, color: phaseColor }}>{big}</span>
        <span className="num" style={{ fontSize: 18, color: 'var(--text2)' }}>{sub}</span>
        {cfg.mode === 'AMRAP' && prep <= 0 && <span className="small" style={{ color: 'var(--accent-text)', marginTop: 12 }}>라운드 끝날 때마다 화면 탭</span>}
      </button>
      {cfg.lines && cfg.lines.length > 0 && <div className="col" style={{ gap: 2, alignItems: 'center' }}>{cfg.lines.map((l, i) => <span key={i} className="small muted">{l}</span>)}</div>}
      <div className="grid2">
        <button type="button" className="btn" onClick={pause}>{pausedAt ? '계속' : '일시정지'}</button>
        {cfg.mode === 'For Time'
          ? <button type="button" className="btn btn-primary" disabled={prep > 0} onClick={() => { beep(1100, 500); finish(t); }}>끝!</button>
          : <button type="button" className="btn" onClick={() => finish(t)}>여기서 끝내기</button>}
      </div>
      {cfg.mode === 'AMRAP' && rounds > 0 && <button type="button" className="btn btn-ghost" onClick={() => setRounds(rounds - 1)}>라운드 하나 빼기</button>}
      <button type="button" className="btn btn-ghost" onClick={reset}>취소</button>
    </main>
  );
}
