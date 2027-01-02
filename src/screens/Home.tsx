import { Logo } from '../Logo';
import { db, dirtyAt, type Plan, type Workout } from '../lib/db';
import { useMemo, useState } from 'react';
import { InstallCard, installCardWanted } from '../Install';
import { levels, saveSeenLevels, seenLevels } from '../lib/level';
import { LevelUp, XpBar } from '../Level';
import { FEATURES } from '../lib/features';
import { earnedTitles, missionsFor, periodKey, titleById, type SportId } from '../lib/titles';
import { Avatar } from '../Avatar';
import { TitleBadge, markSeen, seenTitles } from './Titles';
import { useLive, useSession, go } from '../App';
import { lastBackup, runBackup } from './Settings';
import { driveBackup, getToken, googleReady, lastGoogleBackup } from '../lib/google';
import { addDays, moveText, wodName, fmtLabel, setsLabel, feedbackFor, fmtMinutes, labelDate, relDay, streak, today, weekStart, displayResult } from '../lib/util';

export function WorkoutRow({ w, onClick }: { w: Workout; onClick?: () => void }) {
  return (
    <button type="button" className="list-row" onClick={onClick} style={{ width: '100%', background: 'transparent', border: 'none', borderBottom: '1px solid var(--line)', padding: 0, textAlign: 'left' }}>
      <span className="num muted" style={{ width: 40, fontSize: 13 }}>{relDay(w.date)}</span>
      {w.photos?.length ? <img src={w.photos[0]} alt="" style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'cover', flexShrink: 0 }} /> : null}
      <span className="col" style={{ flex: 1, gap: 0, minWidth: 0 }}>
        <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{wodName(w)}</span>
        <span className="small muted">{w.sport === 'crossfit' ? 'CrossFit' : 'HYROX'} · {fmtLabel(w.format)}{setsLabel(w)}{w.rx ? ' · Rx' : ' · Scaled'}{w.team && w.team > 1 ? ' · Team of 2' : ''}{w.capMin && w.format === 'For Time' ? ` · Cap ${w.capMin} min` : ''}</span>
        {w.best?.length ? <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span className="display" style={{ letterSpacing: 1 }}>NEW BEST</span> · {w.best.map((b) => `${b.name} ${b.lb}lb`).join(', ')}</span> : null}
      </span>
      {w.pr && <span className="pr">PR</span>}
      <span className="num" style={{ fontSize: 17 }}>{displayResult(w.format, w.result) || '-'}</span>
    </button>
  );
}

export function Home() {
  const { profile, toast } = useSession();
  const [lb, setLb] = useState(lastBackup);
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const plans = useLive(() => db.plans.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Plan[]);
  const sorted = [...ws].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const t = today();
  const lv = useMemo(() => levels(FEATURES.levels ? ws : [], profile), [ws, profile]);
  // 레벨업 축하: 마지막으로 본 레벨보다 오르면 한 번 보여 준다
  const [upTick, setUpTick] = useState(0);
  const up = useMemo(() => {
    if (!FEATURES.levels || !ws.length) return [];
    const seen = seenLevels(profile.id!), cur: Record<string, number> = Object.fromEntries([...lv.sports, lv.total].map((s) => [s.id, s.level]));
    if (!seen) { saveSeenLevels(profile.id!, cur); return []; }
    return [...lv.sports, lv.total].filter((s) => s.level > (seen[s.id] || 1)).map((s) => ({ ko: s.ko === '선수' ? '선수 레벨' : s.ko, level: s.level }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lv, upTick]);
  const closeUp = () => { saveSeenLevels(profile.id!, Object.fromEntries([...lv.sports, lv.total].map((s) => [s.id, s.level]))); setUpTick((x) => x + 1); };
  const wk = weekStart(t);
  const week = ws.filter((w) => w.date >= wk && w.date <= t);
  const mins = week.reduce((s, w) => s + (w.durationMin || 0), 0);
  const cf = week.filter((w) => w.sport === 'crossfit').length;
  const hx = week.filter((w) => w.sport === 'hyrox').length;
  const fb = feedbackFor(ws);
  const st = streak(ws);
  const lastOf = (s: 'crossfit' | 'hyrox') => sorted.find((w) => w.sport === s);
  const lastHx = lastOf('hyrox');

  const backupDue = ws.length >= 3 && Date.now() - Math.max(lb, lastGoogleBackup()) > 7 * 86400000 && !(profile.googleSub && Date.now() - lastGoogleBackup() < 7 * 86400000);
  // 구글 연결된 프로필은 파일 말고 드라이브로: 백업 안 된 변경이 3일 넘게 밀리면 알려 준다
  const [gBusy, setGBusy] = useState(false);
  const googleLate = !!profile.googleSub && ws.length > 0 && (!!dirtyAt() || ws.some((w) => w.createdAt > lastGoogleBackup())) && Date.now() - lastGoogleBackup() > 3 * 86400000;
  const backupGoogle = async () => {
    setGBusy(true);
    try { const n = await driveBackup(await getToken(profile.googleEmail)); toast(n ? `다른 폰의 기록 ${n}개를 합치고 백업했어요` : '구글 드라이브에 백업했어요'); }
    catch (e) { toast((e as Error).message); } finally { setGBusy(false); }
  };
  const googleDue = googleReady() && !profile.googleSub && ws.length >= 1;
  const notice = googleLate ? 'gbackup' : backupDue && !profile.googleSub ? 'backup' : installCardWanted() ? 'install' : googleDue ? 'google' : null;

  return (
    <main className="screen">
      <div className="between">
        <a href="#/settings" className="row" style={{ gap: 12, textDecoration: 'none', color: 'inherit', minWidth: 0 }}>
        <Avatar p={profile} size={48} />
        <div className="col" style={{ gap: 2, minWidth: 0 }}>
          <span className="small muted">{labelDate(t)}</span>
          <h1 className="h1">{profile.name} {FEATURES.levels && ws.length > 0 && <span className="num" style={{ fontSize: 16, color: 'var(--accent-text)', verticalAlign: 'middle' }}>LV.{lv.total.level}</span>}</h1>
          {FEATURES.titles && titleById(profile.title) && <span><TitleBadge t={titleById(profile.title)!} size="s" /></span>}
        </div>
        </a>
        <Logo h={14} />
      </div>

      {/* 안내 카드는 한 번에 하나만 (2026-12-06 Jay): 백업 때가 됐으면 백업, 아니면 앱 설치, 아니면 구글 연결 */}
      {notice === 'install' && <InstallCard />}

      {ws.length > 0 && (FEATURES.levels || FEATURES.missions) && (() => {
        const { earned } = earnedTitles(ws, profile), seen = seenTitles(profile.id!);
        if (!seen) markSeen(profile.id!, earned);
        const fresh = seen ? [...earned].filter((id) => !seen.has(id)) : [];
        const wk = periodKey('week', t);
        return (
          <a href="#/titles" className="card col" style={{ gap: 10, textDecoration: 'none', border: fresh.length ? '1px solid var(--accent-line)' : '1px solid var(--line2)' }}>
            <div className="between"><span style={{ fontWeight: 600 }}>레벨 · 이번 주 미션</span><span className="muted">›</span></div>
            {lv.sports.map((s) => {
              const ms = missionsFor('week', wk, ws, s.id as SportId), done = ms.filter((m) => m.done).length, next = ms.find((m) => !m.done);
              return (
                <div key={s.id} className="col" style={{ gap: 4 }}>
                  <div className="between"><span className="small"><b className="num" style={{ fontSize: 16 }}>LV.{s.level}</b> <span className="muted">{s.ko}</span></span><span className="small muted">미션 {done}/{ms.length}</span></div>
                  <XpBar s={s} h={5} />
                  <span className="small muted" style={{ fontSize: 12 }}>{next ? `다음: ${next.text} (${next.cur.toLocaleString('ko-KR')}/${next.goal.toLocaleString('ko-KR')})` : '이번 주 미션 모두 클리어!'}</span>
                </div>
              );
            })}
            {fresh.length > 0 && <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}><span className="pr">NEW</span>{fresh.slice(0, 3).map((id) => <TitleBadge key={id} t={titleById(id)!} size="s" />)}{fresh.length > 3 && <span className="small muted">외 {fresh.length - 3}개</span>}</span>}
          </a>
        );
      })()}
      {ws.length > 0 && FEATURES.titles && !FEATURES.levels && !FEATURES.missions && (() => {
        const { earned } = earnedTitles(ws, profile), seen = seenTitles(profile.id!);
        if (!seen) markSeen(profile.id!, earned);
        const fresh = seen ? [...earned].filter((id) => !seen.has(id)) : [];
        if (!fresh.length) return null;
        return (
          <a href="#/titles" className="card col" style={{ gap: 8, textDecoration: 'none', border: '1px solid var(--accent-line)' }}>
            <div className="between"><span style={{ fontWeight: 600 }}>새 수식어를 얻었어요</span><span className="muted">›</span></div>
            <span className="row" style={{ gap: 6, flexWrap: 'wrap' }}><span className="pr">NEW</span>{fresh.slice(0, 3).map((id) => <TitleBadge key={id} t={titleById(id)!} size="s" />)}{fresh.length > 3 && <span className="small muted">외 {fresh.length - 3}개</span>}</span>
          </a>
        );
      })()}
      {up.length > 0 && <LevelUp items={up} onClose={closeUp} />}

      {notice === 'google' && (
        <a href="#/settings" className="card between" style={{ border: '1px solid var(--line2)', textDecoration: 'none' }}>
          <span className="col" style={{ gap: 0 }}><span style={{ fontWeight: 600 }}>Connect Google</span><span className="small muted">구글 드라이브 백업 + PIN을 잊어도 찾을 수 있어요</span></span>
          <span className="muted">›</span>
        </a>
      )}

      {notice === 'gbackup' && (
        <div className="card between" style={{ border: '1px solid var(--line2)' }}>
          <span className="col" style={{ gap: 0 }}><span style={{ fontWeight: 600 }}>백업이 밀렸어요</span><span className="small muted">누르면 구글에 저장돼요</span></span>
          <button type="button" className="btn btn-light" style={{ minHeight: 40 }} disabled={gBusy} onClick={backupGoogle}>Back Up Now</button>
        </div>
      )}

      {notice === 'backup' && (
        <div className="card between" style={{ border: '1px solid var(--line2)' }}>
          <span className="col" style={{ gap: 0 }}><span style={{ fontWeight: 600 }}>이번 주 백업할 때예요</span><span className="small muted">iCloud나 구글 드라이브에 저장해 두세요</span></span>
          <button type="button" className="btn btn-light" style={{ minHeight: 40 }} onClick={async () => { if ((await runBackup()) !== 'cancelled') { setLb(Date.now()); toast('백업했어요'); } }}>Back Up Now</button>
        </div>
      )}

      <section className="col" style={{ gap: 8 }}>
        {/* 2027-01-02 Jay: 빈 칸이 자리를 많이 먹어서 카드 대신 한 줄로. 줄 전체가 눌림 */}
        <a href="#/record?pre=1" className="between" style={{ minHeight: 44, textDecoration: 'none', color: 'inherit', borderBottom: plans.length ? 'none' : '1px solid var(--line2)' }}>
          <h2 className="h2">Today's WOD</h2><span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>+ Add</span>
        </a>
        {[...plans].sort((a, b) => a.date.localeCompare(b.date)).map((p) => (
            <div key={p.id} className="card-accent col" style={{ gap: 8 }}>
              <div className="between" style={{ alignItems: 'flex-start' }}>
                <a href={'#/record?pre=1&plan=' + p.id} className="col" style={{ gap: 2, minWidth: 0, textDecoration: 'none', color: 'inherit' }}>
                  <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>{p.date === t ? 'Today' : p.date === addDays(t, 1) ? 'Tomorrow' : labelDate(p.date)} · {p.sport === 'crossfit' ? 'CrossFit' : 'HYROX'} · {fmtLabel(p.format)}{setsLabel(p)}{p.capMin ? ` · ${p.format === 'AMRAP' ? '' : 'Cap '}${p.capMin} min` : ''}</span>
                  <span className="big-num" style={{ fontSize: 46, fontWeight: 300, margin: '4px 0 2px', overflowWrap: 'anywhere' }}>{p.name}</span>
                  {p.moves.length > 0 && <span className="small muted">{p.moves.slice(0, 4).map(moveText).join(' / ')}{p.moves.length > 4 ? ` 외 ${p.moves.length - 4}개` : ''}</span>}
                </a>
                <button type="button" className="btn btn-ghost" style={{ minHeight: 36, padding: '0 6px' }} aria-label={p.name + ' 지우기'} onClick={async () => { if (confirm(`넣어 둔 와드 "${p.name}"를 지울까요?`)) { await db.plans.delete(p.id!); toast('지웠어요'); } }}>✕</button>
              </div>
              <div className="grid2" style={{ gridTemplateColumns: '1fr 2fr' }}>
                <button type="button" className="btn" style={{ minHeight: 48 }} onClick={() => go('record?pre=1&plan=' + p.id)}>Edit WOD</button>
                <button type="button" className="btn btn-primary" style={{ minHeight: 48 }} onClick={() => go('record?plan=' + p.id)}>Add Result</button>
              </div>
            </div>
          ))}
      </section>

      {fb.map((f, i) => (
        <div key={i} className={f.tone === 'rest' ? 'card-accent' : 'card'} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontWeight: 600, color: f.tone === 'rest' ? 'var(--accent-text)' : 'var(--text)' }}>{f.title}</span>
          <span className="small muted">{f.body}</span>
        </div>
      ))}

      {/* 2026-12-07 Jay: 홈의 CROSSFIT 카드 삭제(벤치마크는 기록 화면 WOD 이름 옆 Benchmarks에서 고름). 하이록스 카드는 보류 스위치 그대로 */}
      {FEATURES.hyrox && <div className="col">
        {([['hyrox', 'HYROX', lastHx]] as const).map(([s, label, last]) => (
          <button key={s} type="button" className="card" onClick={() => go(s)} style={{ border: '1px solid var(--line2)', textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 120 }}>
            <span className="display" style={{ fontSize: 30, fontWeight: 300 }}>{label}</span>
            <span className="small muted" style={{ marginTop: 'auto' }}>{last ? 'Last · ' + wodName(last) : 'No workouts yet'}</span>
            <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>목표 페이스 · 스톱워치 ›</span>
          </button>
        ))}
      </div>}

      <section className="col" style={{ gap: 10 }}>
        <div className="between"><h2 className="h2">THIS WEEK</h2>{FEATURES.hyrox && <span className="small muted">CrossFit {cf} · HYROX {hx}</span>}</div>
        <div className="grid3">
          <div className="stat"><span>WODS</span><span>{week.length}</span></div>
          <div className="stat"><span>TIME</span><span>{fmtMinutes(mins)}</span></div>
          <div className="stat"><span>STREAK</span><span>{st}<small style={{ fontSize: '0.4em', marginLeft: 4, letterSpacing: 1 }}>{st === 1 ? 'DAY' : 'DAYS'}</small></span></div>
        </div>
        <div aria-hidden="true"><div className="ticks major" /><div className="ticks" /></div>
      </section>

      <section className="col" style={{ gap: 0 }}>
        <div className="between" style={{ marginBottom: 4 }}><h2 className="h2">RECENT</h2>{sorted.length > 0 && <a href="#/history" className="small muted">See All</a>}</div>
        {sorted.length === 0
          ? <div className="empty">첫 WOD를 기록해 보세요.<a href="#/record" className="btn btn-primary" style={{ width: '100%' }}>오늘 운동 기록하기</a></div>
          : sorted.slice(0, 5).map((w) => <WorkoutRow key={w.id} w={w} onClick={() => go('workout?id=' + w.id)} />)}
      </section>
    </main>
  );
}
