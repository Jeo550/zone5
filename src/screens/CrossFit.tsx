import { useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession, go } from '../App';
import { useMemo } from 'react';
import { levels } from '../lib/level';
import { LevelCard } from '../Level';
import { MissionList } from './Titles';
import { BENCHMARKS } from '../lib/benchmarks';
import { displayResult, isBetter, labelDate } from '../lib/util';
import { TrendChart } from '../Chart';
import { WorkoutRow } from './Home';

const bestOf = (ws: Workout[]) => ws.reduce<Workout | undefined>((b, w) => (w.result && (!b || isBetter(w.format, w.result, b.result)) ? w : b), undefined);

export function CrossFit() {
  const { profile } = useSession();
  const all = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const lv = useMemo(() => levels(all, profile), [all, profile]);
  const cf = all.filter((w) => w.sport === 'crossfit');
  const [open, setOpen] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const byName = (n: string) => cf.filter((w) => w.name.trim().toLowerCase() === n.toLowerCase());
  const done = BENCHMARKS.filter((b) => byName(b.name).length);
  const notDone = BENCHMARKS.filter((b) => !byName(b.name).length);
  const list = [...done, ...(showAll ? notDone : notDone.slice(0, Math.max(0, 6 - done.length)))];

  // 근력 PR: 동작 이름 + RM 별 최고 무게
  const lifts = new Map<string, Workout>();
  for (const w of cf.filter((x) => x.format === '근력' && x.result)) {
    const k = w.name; const b = lifts.get(k);
    if (!b || isBetter('근력', w.result, b.result)) lifts.set(k, w);
  }
  const recent = [...cf].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).slice(0, 5);

  return (
    <main className="screen">
      <div className="between">
        <h1 className="display" style={{ fontSize: 40, margin: 0 }}>CROSSFIT</h1>
        <span className="small muted">{cf.length}회 기록</span>
      </div>
      <LevelCard s={lv.sports.find((x) => x.id === 'crossfit')!} />
      <MissionList p="week" ws={all} sport="crossfit" />
      <div className="grid2">
        <a href="#/record?s=crossfit" className="btn btn-primary">+ 기록하기</a>
        <a href="#/timer" className="btn">⏱ 타이머</a>
      </div>

      <section className="col" style={{ gap: 8 }}>
        <div className="between"><h2 className="h2">벤치마크 WOD</h2><span className="small muted">{done.length} / {BENCHMARKS.length} 해봄</span></div>
        <div className="card" style={{ padding: 0 }}>
          {list.map((b) => {
            const ws = byName(b.name); const best = bestOf(ws); const isOpen = open === b.name;
            return (
              <div key={b.name} style={{ borderBottom: '1px solid var(--line)' }}>
                <button type="button" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : b.name)} style={{ width: '100%', background: 'transparent', border: 'none', padding: '12px 16px', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="col" style={{ gap: 0, flex: 1, minWidth: 0 }}>
                    <span style={{ fontWeight: 900 }}>{b.name} <span className="tag" style={{ marginLeft: 4 }}>{b.kind === 'Hero' ? 'Hero' : 'Girl'}</span></span>
                    <span className="small muted" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.desc}</span>
                  </span>
                  <span className="num" style={{ fontSize: 18, color: best ? 'var(--text)' : 'var(--faint)' }}>{best ? displayResult(best.format, best.result) : '—'}</span>
                </button>
                {isOpen && (
                  <div className="col" style={{ gap: 10, padding: '0 16px 14px' }}>
                    {ws.length > 0 && <TrendChart ws={ws} />}
                    {ws.length > 0 && <span className="small muted">{ws.length}번 · 최고 {best ? `${displayResult(best.format, best.result)} (${labelDate(best.date)})` : '-'}</span>}
                    <button type="button" className="btn btn-light" onClick={() => go('record?bench=' + encodeURIComponent(b.name))}>{ws.length ? '다시 도전하기' : '이 WOD 하기'}</button>
                  </div>
                )}
              </div>
            );
          })}
          {!showAll && notDone.length > list.length - done.length && <button type="button" className="btn btn-ghost" style={{ width: '100%' }} onClick={() => setShowAll(true)}>전체 {BENCHMARKS.length}개 보기</button>}
        </div>
      </section>

      {lifts.size > 0 && (
        <section className="col" style={{ gap: 8 }}>
          <h2 className="h2">근력 PR</h2>
          <div className="grid2">{[...lifts.values()].map((w) => <div key={w.name} className="stat"><span>{w.name}</span><span>{displayResult('근력', w.result)}</span></div>)}</div>
        </section>
      )}

      <section className="col" style={{ gap: 0 }}>
        <h2 className="h2" style={{ marginBottom: 4 }}>최근 크로스핏</h2>
        {recent.length ? recent.map((w) => <WorkoutRow key={w.id} w={w} onClick={() => go('history?d=' + w.date)} />) : <div className="empty">아직 크로스핏 기록이 없어요.</div>}
      </section>
    </main>
  );
}
