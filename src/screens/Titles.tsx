import { FEATURES } from '../lib/features';
import { useMemo, useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession } from '../App';
import { shownCats, SPORTS, TIER_NAME, TITLES, earnedTitles, missionsFor, periodKey, periodRange, type Cat, type Mission, type Period, type SportId, type Tier, type Title } from '../lib/titles';
import { levels } from '../lib/level';
import { LevelCard } from '../Level';
import { today } from '../lib/util';

const SEEN = (pid: number) => 'zone5-titles-seen-' + pid;
export function seenTitles(pid: number): Set<string> | null { try { const v = localStorage.getItem(SEEN(pid)); return v ? new Set(JSON.parse(v)) : null; } catch { return null; } }
export function markSeen(pid: number, ids: Set<string>) { try { localStorage.setItem(SEEN(pid), JSON.stringify([...ids])); } catch { /* ignore */ } }

// 등급별 모양: 브론즈 회색 테두리 → 레전드 버건디 채움
export function TitleBadge({ t, size = 'm' }: { t: Title; size?: 's' | 'm' }) {
  const st: Record<Tier, React.CSSProperties> = {
    b: { border: '1px solid var(--line2)', color: 'var(--muted)' },
    s: { border: '1px solid var(--muted)', color: 'var(--text2)' },
    g: { border: '1px solid var(--text2)', color: 'var(--text)' },
    p: { border: '1px solid var(--accent-line)', color: 'var(--text)', background: 'var(--accent-bg)' },
    l: { border: '1px solid var(--accent)', color: 'var(--text)', background: 'var(--accent)' }
  };
  return <span style={{ ...st[t.tier], borderRadius: 999, padding: size === 's' ? '1px 8px' : '3px 10px', fontSize: size === 's' ? 11 : 13, fontWeight: 600, whiteSpace: 'nowrap', display: 'inline-block' }}>{t.name}</span>;
}

const PERIOD_NAME: Record<Period, string> = { week: '이번 주', month: '이번 달', season: '이번 시즌' };

export function MissionList({ p, ws, sport }: { p: Period; ws: Workout[]; sport: SportId }) {
  const key = periodKey(p, today());
  const ms = missionsFor(p, key, ws, sport);
  const ko = SPORTS.find((x) => x.id === sport)!.ko;
  const [, end] = periodRange(p, key);
  const left = Math.max(0, Math.round((new Date(end + 'T23:59:59').getTime() - Date.now()) / 86400000));
  const done = ms.filter((m) => m.done).length;
  return (
    <div className="card col" style={{ gap: 10 }}>
      <div className="between"><h2 className="h2">{PERIOD_NAME[p]} {ko} 미션</h2><span className="small muted">{done}/{ms.length} · {left}일 남음</span></div>
      {ms.map((m: Mission) => (
        <div key={m.id} className="col" style={{ gap: 4 }}>
          <div className="between"><span className="small" style={{ fontWeight: 600, textDecoration: m.done ? 'line-through' : 'none', color: m.done ? 'var(--muted)' : 'var(--text)' }}>{m.done ? '✓ ' : ''}{m.text}</span><span className="num small muted">{m.cur}/{m.goal}</span></div>
          <span style={{ height: 4, background: 'var(--line)', borderRadius: 2, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: (m.cur / m.goal) * 100 + '%', background: m.done ? 'var(--text2)' : 'var(--accent-line)' }} /></span>
        </div>
      ))}
      {done === ms.length && <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>모두 클리어! 보너스 XP를 받았어요.</span>}
    </div>
  );
}

export function Titles() {
  const { profile, toast } = useSession();
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const { s, earned } = useMemo(() => earnedTitles(ws, profile), [ws, profile]);
  const [tab, setTab] = useState<'mission' | 'title'>(FEATURES.missions ? 'mission' : 'title');
  const [sport, setSport] = useState<SportId>(() => (ws.some((w) => w.sport === 'hyrox') && !ws.some((w) => w.sport === 'crossfit') ? 'hyrox' : 'crossfit'));
  const lv = useMemo(() => levels(ws, profile), [ws, profile]);
  const [cat, setCat] = useState<Cat | '보유'>('보유');
  const [open, setOpen] = useState<string | null>(null);
  const [seen] = useState(() => seenTitles(profile.id!) || new Set<string>());
  // 이 화면을 열면 새로 얻은 수식어를 본 것으로 처리
  useMemo(() => { if (ws.length) markSeen(profile.id!, earned); }, [earned, ws.length, profile.id]);

  const list = TITLES.filter((t) => (cat === '보유' ? earned.has(t.id) : t.cat === cat));
  const order: Record<Tier, number> = { l: 0, p: 1, g: 2, s: 3, b: 4 };
  if (cat === '보유') list.sort((a, b) => order[a.tier] - order[b.tier]);
  const wear = async (t?: Title) => { await db.profiles.update(profile.id!, { title: t?.id }); toast(t ? `'${t.name}' 수식어를 달았어요` : '수식어를 뗐어요'); };

  return (
    <main className="screen">
      <h1 className="h1">{FEATURES.missions ? '수식어·미션' : '수식어'}</h1>
      {FEATURES.missions && <div className="seg" role="group" aria-label="보기"><button type="button" aria-pressed={tab === 'mission'} onClick={() => setTab('mission')}>미션</button><button type="button" aria-pressed={tab === 'title'} onClick={() => setTab('title')}>수식어 {earned.size}/{TITLES.length}</button></div>}

      {tab === 'mission' ? (
        <>
          <div className="seg" role="group" aria-label="종목">{SPORTS.map((x) => <button key={x.id} type="button" aria-pressed={sport === x.id} onClick={() => setSport(x.id)}>{x.ko}{FEATURES.levels ? ` LV.${lv.sports.find((y) => y.id === x.id)!.level}` : ''}</button>)}</div>
          {FEATURES.levels && <LevelCard s={lv.sports.find((x) => x.id === sport)!} />}
          <MissionList p="week" ws={ws} sport={sport} />
          <MissionList p="month" ws={ws} sport={sport} />
          <MissionList p="season" ws={ws} sport={sport} />
          <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>미션은 종목마다 매주 월요일, 매달 1일, 분기마다 새로 바뀌어요. 미션을 깨면 그 종목 XP가 쌓여 레벨이 올라요. 지금까지 다 깬 주 {s.missionWeeks}번, 달 {s.missionMonths}번, 시즌 {s.missionSeasons}번.</p>
        </>
      ) : (
        <>
          <div className="chips" style={{ overflowX: 'auto', flexWrap: 'nowrap', paddingBottom: 2 }}>
            {(['보유', ...shownCats()] as (Cat | '보유')[]).map((c) => <button key={c} type="button" className="chip" style={{ flexShrink: 0 }} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}{c === '보유' ? ` ${earned.size}` : ` ${TITLES.filter((t) => t.cat === c && earned.has(t.id)).length}/${TITLES.filter((t) => t.cat === c).length}`}</button>)}
          </div>
          {list.length === 0 && <p className="small muted" style={{ margin: 0 }}>아직 얻은 수식어가 없어요. 카테고리를 눌러서 조건을 확인해 보세요.</p>}
          <div className="col" style={{ gap: 0 }}>
            {list.map((t) => {
              const got = earned.has(t.id), hideIt = t.hidden && !got, isNew = got && !seen.has(t.id) && seen.size > 0;
              const pr = !got && t.prog ? t.prog(s) : null;
              return (
                <button key={t.id} type="button" className="toggle-row" style={{ minHeight: 56, alignItems: 'center', opacity: got ? 1 : 0.55 }} aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>
                  <span className="col" style={{ gap: 3, flex: 1, minWidth: 0, textAlign: 'left' }}>
                    <span className="row" style={{ gap: 6 }}>{hideIt ? <span style={{ fontWeight: 600, color: 'var(--muted)' }}>???</span> : <TitleBadge t={t} />}{isNew && <span className="pr">NEW</span>}{profile.title === t.id && <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>착용 중</span>}</span>
                    <span className="small muted" style={{ fontSize: 12 }}>{hideIt ? '히든 수식어. 조건은 얻으면 공개돼요' : t.desc}{pr ? ` · ${pr[0].toLocaleString('ko-KR')}/${pr[1].toLocaleString('ko-KR')}` : ''}</span>
                    {pr && <span style={{ height: 3, background: 'var(--line)', borderRadius: 2, overflow: 'hidden', width: '100%' }}><span style={{ display: 'block', height: '100%', width: Math.min(100, (pr[0] / pr[1]) * 100) + '%', background: 'var(--text2)' }} /></span>}
                  </span>
                  <span className="small muted" style={{ marginLeft: 8, flexShrink: 0 }}>{TIER_NAME[t.tier]}</span>
                  {open === t.id && got && (
                    <span role="button" tabIndex={0} className="btn btn-light" style={{ minHeight: 36, padding: '0 12px', marginLeft: 8, fontSize: 13, display: 'inline-flex', alignItems: 'center' }} onClick={(e) => { e.stopPropagation(); wear(profile.title === t.id ? undefined : t); }}>{profile.title === t.id ? '떼기' : '달기'}</span>
                  )}
                </button>
              );
            })}
          </div>
        </>
      )}
    </main>
  );
}
