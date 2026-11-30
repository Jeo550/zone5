import { useEffect, useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession, go } from '../App';
import { useMemo } from 'react';
import { levels } from '../lib/level';
import { LevelCard } from '../Level';
import { FEATURES } from '../lib/features';
import { MissionList } from './Titles';
import { today } from '../lib/util';
import { WorkoutRow } from './Home';

// 하이록스 구간. share = 평균적인 완주자 기준 전체 시간 대비 비율(%) — 대략적인 추정치
export const STATIONS = ['SkiErg 1000m', 'Sled Push 50m', 'Sled Pull 50m', 'Burpee Broad Jump 80m', 'Row 1000m', 'Farmers Carry 200m', 'Sandbag Lunges 100m', 'Wall Balls 100'];
const STATION_KO = ['스키', '슬레드 푸시', '슬레드 풀', '버피 브로드 점프', '로잉', '파머스 캐리', '샌드백 런지', '월볼'];
const RUN_SHARE = [5.9, 6.2, 6.2, 6.2, 6.2, 6.2, 6.2, 6.7];
const STATION_SHARE = [5.6, 4.6, 5.9, 6.8, 5.8, 2.6, 5.4, 6.3];
const RZ_SHARE = 7.2; // 록스존 합계
const TARGET_KEY = 'zone5-hyrox-target';
const RACE_KEY = 'zone5-hyrox-race';

export const hms = (s: number) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(x).padStart(2, '0'); };
function parseHms(t: string): number | null {
  const p = t.trim().split(':').map(Number);
  if (!t.trim() || p.some((x) => Number.isNaN(x))) return null;
  if (p.length === 1) return p[0] * 60;
  return p.reduce((a, x) => a * 60 + x, 0);
}
function getTarget(): number | null { try { return Number(localStorage.getItem(TARGET_KEY)) || null; } catch { return null; } }

interface Seg { label: string; kind: 'run' | 'station' | 'rz'; idx: number; target?: number }
export function targetPlan(total: number): Seg[] {
  const segs: Seg[] = [];
  for (let i = 0; i < 8; i++) {
    segs.push({ label: `Run ${i + 1}`, kind: 'run', idx: i, target: (total * RUN_SHARE[i]) / 100 });
    segs.push({ label: STATIONS[i], kind: 'station', idx: i, target: (total * STATION_SHARE[i]) / 100 });
  }
  return segs;
}

// 구간 기록 표 (일지·결과 화면 공용). 목표 대비 가장 많이 밀린 구간 2개 표시
export function Splits({ splits, target }: { splits: { label: string; sec: number }[]; target?: number | null }) {
  const total = splits.reduce((a, s) => a + s.sec, 0);
  const rz = splits.filter((s) => s.label === 'Roxzone').reduce((a, s) => a + s.sec, 0);
  const main = splits.filter((s) => s.label !== 'Roxzone');
  const plan = targetPlan(target || total);
  const ratio = main.map((s) => { const p = plan.find((x) => x.label === s.label); return p?.target ? s.sec / p.target : 1; });
  const worst = [...ratio].map((r, i) => [r, i]).sort((a, b) => b[0] - a[0]).slice(0, 2).filter(([r]) => r > 1.05).map(([, i]) => i);
  return (
    <div className="col" style={{ gap: 0 }}>
      {main.map((s, i) => {
        const p = plan.find((x) => x.label === s.label); const bad = worst.includes(i);
        return (
          <div key={i} className="between" style={{ minHeight: 30, borderBottom: '1px solid var(--line)' }}>
            <span className="small" style={{ color: s.label.startsWith('Run') ? 'var(--muted)' : 'var(--text)', fontWeight: s.label.startsWith('Run') ? 400 : 700 }}>{s.label}{bad && <span className="pr" style={{ marginLeft: 6 }}>느림</span>}</span>
            <span className="row" style={{ gap: 10 }}>
              {p?.target && target ? <span className="small num" style={{ color: s.sec > p.target ? 'var(--accent-text)' : 'var(--muted)', fontWeight: 500 }}>{s.sec > p.target ? '+' : '−'}{hms(Math.abs(s.sec - p.target))}</span> : null}
              <span className="num" style={{ color: bad ? 'var(--accent-text)' : 'var(--text)' }}>{hms(s.sec)}</span>
            </span>
          </div>
        );
      })}
      {rz > 0 && <div className="between" style={{ minHeight: 30 }}><span className="small muted">록스존 합계</span><span className="num">{hms(rz)}</span></div>}
    </div>
  );
}

export function Hyrox() {
  const { profile } = useSession();
  const all = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const lv = useMemo(() => levels(all, profile), [all, profile]);
  const hx = all.filter((w) => w.sport === 'hyrox').sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const [input, setInput] = useState(() => { const t = getTarget(); return t ? hms(t) : ''; });
  const total = parseHms(input);
  const plan = total ? targetPlan(total) : [];
  const save = (v: string) => { setInput(v); const s = parseHms(v); try { if (s) localStorage.setItem(TARGET_KEY, String(s)); } catch { /* ignore */ } };
  const lastRace = hx.find((w) => w.splits?.length);

  return (
    <main className="screen">
      <div className="between">
        <h1 className="display" style={{ fontSize: 40, margin: 0 }}>HYROX</h1>
        <span className="small muted">{hx.length}회 기록</span>
      </div>
      {FEATURES.levels && <LevelCard s={lv.sports.find((x) => x.id === 'hyrox')!} />}
      {FEATURES.missions && <MissionList p="week" ws={all} sport="hyrox" />}
      <div className="grid2">
        <a href="#/hyrox-race" className="btn btn-primary">⏱ 레이스 스톱워치</a>
        <a href="#/record?s=hyrox" className="btn">+ 기록하기</a>
      </div>

      <section className="card col" style={{ gap: 12 }}>
        <h2 className="h2">목표 시간 → 구간별 목표</h2>
        <label className="label">목표 완주 시간<input className="num" value={input} onChange={(e) => save(e.target.value)} placeholder="예: 1:25:00" style={{ fontSize: 22 }} /></label>
        {total && total > 1200 ? (
          <>
            <div className="grid3">
              <div className="stat"><span>러닝 페이스</span><span>{hms((total * RUN_SHARE.reduce((a, b) => a + b) / 100) / 8)}<small className="small muted">/km</small></span></div>
              <div className="stat"><span>스테이션 합</span><span>{hms((total * STATION_SHARE.reduce((a, b) => a + b)) / 100)}</span></div>
              <div className="stat"><span>록스존 합</span><span>{hms((total * RZ_SHARE) / 100)}</span></div>
            </div>
            <div className="col" style={{ gap: 0 }}>
              {plan.map((s, i) => (
                <div key={i} className="between" style={{ minHeight: 34, borderBottom: '1px solid var(--line)' }}>
                  <span className="small" style={{ color: s.kind === 'run' ? 'var(--muted)' : 'var(--text)', fontWeight: s.kind === 'run' ? 400 : 700 }}>{s.kind === 'run' ? s.label : `${s.label} · ${STATION_KO[s.idx]}`}</span>
                  <span className="num">{hms(s.target!)}</span>
                </div>
              ))}
            </div>
            <span className="small muted">평균적인 완주자의 구간 비율로 나눈 추정치예요. 스톱워치에서 이 목표와 비교해 줘요.</span>
          </>
        ) : <span className="small muted">h:mm:ss로 넣으면 러닝 8구간과 스테이션 8개의 목표 시간을 나눠 드려요.</span>}
      </section>

      {lastRace && (
        <section className="card col" style={{ gap: 8 }}>
          <div className="between"><h2 className="h2">최근 레이스 구간</h2><span className="num">{lastRace.result}</span></div>
          <Splits splits={lastRace.splits!} target={getTarget()} />
        </section>
      )}

      <section className="col" style={{ gap: 0 }}>
        <h2 className="h2" style={{ marginBottom: 4 }}>최근 하이록스</h2>
        {hx.length ? hx.slice(0, 5).map((w) => <WorkoutRow key={w.id} w={w} onClick={() => go('history?d=' + w.date)} />) : <div className="empty">아직 하이록스 기록이 없어요.</div>}
      </section>
    </main>
  );
}

interface RaceState { start: number; marks: number[]; rz: boolean; kind: 'race' | 'sim'; stopped?: number }

function raceSegs(rz: boolean): { label: string; kind: Seg['kind'] }[] {
  const out: { label: string; kind: Seg['kind'] }[] = [];
  for (let i = 0; i < 8; i++) {
    out.push({ label: `Run ${i + 1}`, kind: 'run' });
    if (rz) out.push({ label: 'Roxzone', kind: 'rz' });
    out.push({ label: STATIONS[i], kind: 'station' });
    if (rz && i < 7) out.push({ label: 'Roxzone', kind: 'rz' });
  }
  return out;
}

export function HyroxRace() {
  const { profile, toast } = useSession();
  const [st, setSt] = useState<RaceState | null>(() => { try { return JSON.parse(localStorage.getItem(RACE_KEY) || 'null'); } catch { return null; } });
  const [rz, setRz] = useState(true);
  const [kind, setKind] = useState<'race' | 'sim'>('sim');
  const [now, setNow] = useState(Date.now());
  const persist = (s: RaceState | null) => { setSt(s); try { if (s) localStorage.setItem(RACE_KEY, JSON.stringify(s)); else localStorage.removeItem(RACE_KEY); } catch { /* ignore */ } };

  useEffect(() => { if (!st || st.stopped) return; const id = setInterval(() => setNow(Date.now()), 200); return () => clearInterval(id); }, [st]);

  if (!st) {
    return (
      <main className="screen">
        <h1 className="h1">레이스 스톱워치</h1>
        <div className="seg" role="group" aria-label="종류"><button type="button" aria-pressed={kind === 'sim'} onClick={() => setKind('sim')}>시뮬레이션</button><button type="button" aria-pressed={kind === 'race'} onClick={() => setKind('race')}>대회</button></div>
        <button type="button" className="toggle-row" aria-pressed={rz} onClick={() => setRz(!rz)}>
          <span className="col" style={{ gap: 0 }}><span style={{ fontWeight: 700 }}>록스존 따로 재기</span><span className="small muted">러닝↔스테이션 사이 이동 시간을 따로 봐요</span></span>
          <span className={'box' + (rz ? ' on' : '')} aria-hidden="true">{rz && '✓'}</span>
        </button>
        <p className="small muted" style={{ margin: 0 }}>구간이 끝날 때마다 화면 아무 데나 크게 한 번 탭하면 다음 구간으로 넘어가요. 화면이 꺼져도 시간은 계속 흘러요.</p>
        {getTarget() && <div className="card-accent small">목표 {hms(getTarget()!)} 기준으로 구간마다 비교해 줘요.</div>}
        <button type="button" className="btn btn-primary" style={{ minHeight: 64, fontSize: 18 }} onClick={() => persist({ start: Date.now(), marks: [], rz, kind })}>출발</button>
        <a href="#/hyrox" className="btn btn-ghost">하이록스 페이지로</a>
      </main>
    );
  }

  const segs = raceSegs(st.rz);
  const end = st.stopped ?? now;
  const times = [st.start, ...st.marks];
  const splits = st.marks.map((m, i) => ({ label: segs[i].label, sec: (m - times[i]) / 1000 }));
  const finished = st.marks.length >= segs.length;
  const cur = segs[st.marks.length];
  const curSec = (end - times[times.length - 1]) / 1000;
  const total = (end - st.start) / 1000;
  const target = getTarget();
  const plan = target ? targetPlan(target) : [];
  const curTarget = cur ? plan.find((p) => p.label === cur.label)?.target : undefined;

  const tap = () => { if (finished) return; try { navigator.vibrate?.(40); } catch { /* ignore */ } const marks = [...st.marks, Date.now()]; persist({ ...st, marks, stopped: marks.length >= segs.length ? Date.now() : undefined }); };
  const undo = () => { if (!st.marks.length) return; persist({ ...st, marks: st.marks.slice(0, -1), stopped: undefined }); };
  const saveRace = async () => {
    const sec = splits.reduce((a, s) => a + s.sec, 0);
    const w: Workout = { profileId: profile.id!, date: today(), sport: 'hyrox', format: 'For Time', name: st.kind === 'race' ? 'HYROX 레이스' : 'HYROX 시뮬레이션', result: hms(sec), durationMin: Math.round(sec / 60), rx: true, moves: [], tags: [], good: '', bad: '', next: '', pr: false, createdAt: Date.now(), splits: splits.map((s) => ({ label: s.label, sec: Math.round(s.sec) })) };
    const prev = await db.workouts.where('profileId').equals(profile.id!).filter((x) => x.sport === 'hyrox' && x.name === w.name && !!x.result).toArray();
    const { isBetter } = await import('../lib/util');
    w.pr = prev.length > 0 && prev.every((x) => isBetter('For Time', w.result, x.result));
    const id = await db.workouts.add(w);
    persist(null); toast(w.pr ? '새 PR이에요! 🔥' : '저장했어요'); go('share?id=' + id);
  };

  if (finished || st.stopped) {
    return (
      <main className="screen">
        <div className="between"><h1 className="h1">{finished ? '완주!' : '멈춤'}</h1><span className="display" style={{ fontSize: 40 }}>{hms(splits.reduce((a, s) => a + s.sec, 0))}</span></div>
        {target && <span className="small muted">목표 {hms(target)} · {splits.reduce((a, s) => a + s.sec, 0) <= target ? '목표 달성 🔥' : `목표보다 ${hms(splits.reduce((a, s) => a + s.sec, 0) - target)} 늦음`}</span>}
        <div className="card"><Splits splits={splits.map((s) => ({ ...s, sec: Math.round(s.sec) }))} target={target} /></div>
        <button type="button" className="btn btn-primary" style={{ minHeight: 56 }} onClick={saveRace}>기록 저장하고 공유</button>
        {!finished && <button type="button" className="btn" onClick={() => persist({ ...st, stopped: undefined })}>이어서 하기</button>}
        <button type="button" className="btn btn-ghost" onClick={() => { if (confirm('이 기록을 버릴까요?')) persist(null); }}>버리기</button>
      </main>
    );
  }

  const nextSeg = segs[st.marks.length + 1];
  return (
    <main className="screen" style={{ minHeight: '100dvh', paddingBottom: 130 }}>
      <div className="between"><span className="small muted">{st.marks.length + 1} / {segs.length}</span><span className="num" style={{ fontSize: 20 }}>{hms(total)}</span></div>
      <button type="button" onClick={tap} aria-label={`${cur.label} 끝, 다음 구간으로`} style={{ flex: 1, minHeight: '58dvh', borderRadius: 20, border: '1px solid var(--line2)', background: cur.kind === 'station' ? 'var(--accent-bg)' : 'var(--card)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
        <span style={{ fontSize: 22, fontWeight: 900, color: cur.kind === 'station' ? 'var(--accent-text)' : 'var(--text)' }}>{cur.label}</span>
        <span className="display" style={{ fontSize: 110 }}>{hms(curSec)}</span>
        {curTarget && <span className="num small" style={{ color: curSec > curTarget ? 'var(--accent-text)' : 'var(--muted)' }}>목표 {hms(curTarget)}</span>}
        <span className="small muted" style={{ marginTop: 18 }}>탭 → 다음: {nextSeg ? nextSeg.label : '골인'}</span>
      </button>
      <div className="grid2">
        <button type="button" className="btn" disabled={!st.marks.length} onClick={undo}>되돌리기</button>
        <button type="button" className="btn" onClick={() => persist({ ...st, stopped: Date.now() })}>멈추기</button>
      </div>
    </main>
  );
}
