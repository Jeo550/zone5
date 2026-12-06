import { useRef, useState } from 'react';
import { db, exportBackup, importBackup, hashPin, type Profile, type Workout } from '../lib/db';
import { useLive, useSession } from '../App';
import { today } from '../lib/util';
import { AthleteCard } from './Athlete';
import { TitleBadge } from './Titles';
import { FEATURES } from '../lib/features';
import { SPORTS, TITLES, earnedTitles, missionsFor, periodKey, titleById } from '../lib/titles';
import { useMemo } from 'react';
import { Avatar, makeAvatar } from '../Avatar';
import { validYear } from './Profile';
import { healthConnected, healthSupported } from '../lib/health';
import { driveBackup, driveRestore, getToken, googleReady, lastGoogleBackup, linkProfile, maskEmail, signOutGoogle } from '../lib/google';

export const BACKUP_KEY = 'zone5-last-backup';
export function lastBackup(): number { try { return Number(localStorage.getItem(BACKUP_KEY)) || 0; } catch { return 0; } }

export async function runBackup(): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const blob = await exportBackup();
  const file = new File([blob], `zone5-backup-${today()}.json`, { type: 'application/json' });
  let how: 'shared' | 'downloaded' | 'cancelled' = 'downloaded';
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'ZONE5 백업' }); how = 'shared'; } catch { return 'cancelled'; }
  } else {
    const url = URL.createObjectURL(file);
    const a = document.createElement('a'); a.href = url; a.download = file.name; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
  try { localStorage.setItem(BACKUP_KEY, String(Date.now())); } catch { /* ignore */ }
  return how;
}

export function Settings({ onNewProfile, onSwitch }: { onNewProfile: () => void; onSwitch: (id: number) => void }) {
  const { profile, toast } = useSession();
  const profiles = useLive(() => db.profiles.toArray(), [], [] as Profile[]);
  const allWs = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const count = allWs.length;
  const owned = useMemo(() => { const e = earnedTitles(allWs, profile).earned; const order = { l: 0, p: 1, g: 2, s: 3, b: 4 } as Record<string, number>; return TITLES.filter((t) => e.has(t.id)).sort((a, b) => order[a.tier] - order[b.tier]); }, [allWs, profile]);
  const [pick, setPick] = useState(false);
  const avRef = useRef<HTMLInputElement>(null);
  const setAvatar = async (f?: File) => { try { const a = f ? await makeAvatar(f) : undefined; await db.profiles.update(profile.id!, { avatar: a }); toast(a ? '프로필 사진을 바꿨어요' : '프로필 사진을 뺐어요'); } catch (e) { toast((e as Error).message); } };
  const wearTitle = async (id?: string) => { await db.profiles.update(profile.id!, { title: id }); toast(id ? `'${titleById(id)!.name}' 수식어를 달았어요` : '수식어를 뗐어요'); setPick(false); };
  const tCount = useMemo(() => ({ got: owned.length, week: !FEATURES.missions ? 0 : SPORTS.reduce((a, sp) => a + missionsFor('week', periodKey('week', today()), allWs, sp.id).filter((m) => m.done).length, 0) }), [allWs, profile]);
  const [edit, setEdit] = useState(false);
  const [name, setName] = useState(profile.name);
  const [box, setBox] = useState(profile.box);
  const [gender, setGender] = useState(profile.gender);
  const [weight, setWeight] = useState(profile.weight ? String(profile.weight) : '');
  const [birth, setBirth] = useState(profile.birthYear ? String(profile.birthYear) : '');
  const [newPin, setNewPin] = useState('');
  const [, force] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);
  const lb = lastBackup();

  const saveProfile = async () => {
    const patch: Partial<Profile> = { name: name.trim() || profile.name, box: box.trim(), gender, weight: Number(weight) || undefined, birthYear: validYear(birth) };
    if (/^\d{4}$/.test(newPin)) patch.pinHash = await hashPin(newPin);
    await db.profiles.update(profile.id!, patch);
    setEdit(false); setNewPin(''); toast('저장했어요');
  };
  const removePin = async () => { await db.profiles.update(profile.id!, { pinHash: undefined }); toast('PIN 잠금을 껐어요'); };

  const backup = async () => {
    const r = await runBackup();
    if (r !== 'cancelled') { toast(r === 'shared' ? '백업했어요. iCloud나 구글 드라이브에 저장하세요' : '백업 파일을 저장했어요'); force((x) => x + 1); }
  };
  const restore = async (f: File) => {
    if (!confirm('백업 파일로 바꾸면 지금 폰에 있는 기록이 지워져요. 계속할까요?')) return;
    try { const r = await importBackup(await f.text()); toast(`기록 ${r.workouts}개를 불러왔어요`); setTimeout(() => location.reload(), 800); }
    catch (e) { toast((e as Error).message); }
  };
  const [gBusy, setGBusy] = useState(false);
  const gRun = async (fn: () => Promise<void>) => { setGBusy(true); try { await fn(); } catch (e) { toast((e as Error).message); } finally { setGBusy(false); force((x) => x + 1); } };
  const gLink = () => gRun(async () => { const t = await getToken(undefined, true); const email = await linkProfile(profile.id!, t); await driveBackup(t); toast(`${email} 연결 완료, 백업했어요`); });
  const gBackup = () => gRun(async () => { const t = await getToken(profile.googleEmail); await driveBackup(t); toast('구글 드라이브에 백업했어요'); });
  const gRestore = () => gRun(async () => {
    if (!confirm('구글 드라이브 백업으로 바꾸면 지금 폰에 있는 기록이 그 백업으로 바뀌어요. 계속할까요?')) return;
    const t = await getToken(profile.googleEmail); const r = await driveRestore(t);
    if (!r) { toast('구글 드라이브에 백업이 없어요'); return; }
    toast(`기록 ${r.workouts}개를 불러왔어요`); setTimeout(() => location.reload(), 800);
  });
  const gUnlink = async () => { if (!confirm('구글 연결을 끊으면 PIN을 잊었을 때 찾을 수 없어요. 끊을까요?')) return; await db.profiles.update(profile.id!, { googleSub: undefined, googleEmail: undefined }); signOutGoogle(); toast('연결을 끊었어요'); };
  const glb = lastGoogleBackup();

  const deleteProfile = async () => {
    if (!confirm(`${profile.name} 프로필과 기록 ${count}개를 모두 지울까요? 되돌릴 수 없어요.`)) return;
    await db.transaction('rw', db.profiles, db.workouts, db.plans, async () => {
      await db.workouts.where('profileId').equals(profile.id!).delete();
      await db.plans.where('profileId').equals(profile.id!).delete();
      await db.profiles.delete(profile.id!);
    });
    const other = profiles.find((p) => p.id !== profile.id);
    if (other) onSwitch(other.id!); else location.reload();
  };

  return (
    <main className="screen">
      <h1 className="h1">Profile</h1>
      <div className="card row" style={{ gap: 14 }}>
        <button type="button" aria-label="프로필 사진 바꾸기" onClick={() => avRef.current?.click()} style={{ position: 'relative', background: 'none', border: 'none', padding: 0, flexShrink: 0 }}>
          <Avatar p={profile} size={56} />
          <span aria-hidden="true" style={{ position: 'absolute', right: -2, bottom: -2, width: 22, height: 22, borderRadius: '50%', background: 'var(--accent)', border: '2px solid var(--card)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#EDEBE7" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" /><circle cx="12" cy="13" r="4" /></svg>
          </span>
        </button>
        <input ref={avRef} type="file" accept="image/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setAvatar(f); e.target.value = ''; }} />
        <span className="col" style={{ gap: 0, flex: 1 }}>
          <span style={{ fontWeight: 900, fontSize: 18 }}>{profile.name}</span>
          {FEATURES.titles && (
            <button type="button" onClick={() => setPick(!pick)} style={{ background: 'none', border: 'none', padding: '2px 0', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 6 }} aria-expanded={pick}>
            {titleById(profile.title) ? <TitleBadge t={titleById(profile.title)!} size="s" /> : <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>+ 수식어 달기</span>}
            <span className="small muted">{pick ? '▴' : '▾'}</span>
          </button>
          )}
          <span className="small muted">{[profile.box, profile.gender === 'm' ? '남' : '여', profile.weight ? profile.weight + 'kg' : '', profile.birthYear ? (new Date().getFullYear() - profile.birthYear) + '세' : ''].filter(Boolean).join(' · ')} · 기록 {count}개</span>
        </span>
        <button type="button" className="btn" style={{ minHeight: 40 }} onClick={() => setEdit(!edit)}>{edit ? 'Close' : 'Edit'}</button>
      </div>

      {FEATURES.titles && pick && (
        <div className="card col" style={{ gap: 10 }}>
          <span className="small muted">내가 얻은 수식어 {owned.length}개 중 하나만 달 수 있어요. 홈과 내 정보에 보여요.</span>
          {owned.length === 0 ? <span className="small">아직 얻은 수식어가 없어요. <a href="#/titles">조건 보기</a></span> : (
            <div className="chips" style={{ maxHeight: 260, overflowY: 'auto' }}>
              <button type="button" className="chip" aria-pressed={!profile.title} onClick={() => wearTitle(undefined)}>없음</button>
              {owned.map((t) => <button key={t.id} type="button" onClick={() => wearTitle(t.id)} aria-pressed={profile.title === t.id} style={{ background: 'none', border: 'none', padding: 2, borderRadius: 8, outline: profile.title === t.id ? '2px solid var(--accent)' : 'none' }}><TitleBadge t={t} size="s" /></button>)}
            </div>
          )}
        </div>
      )}

      {edit && (
        <div className="card col" style={{ gap: 12 }}>
          <label className="label">닉네임<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <label className="label">소속 박스<input value={box} onChange={(e) => setBox(e.target.value)} /></label>
          <div className="grid2">
            <div className="label">성별<div className="seg" role="group" aria-label="성별"><button type="button" aria-pressed={gender === 'm'} onClick={() => setGender('m')}>남</button><button type="button" aria-pressed={gender === 'f'} onClick={() => setGender('f')}>여</button></div></div>
            <label className="label">체중 kg<input className="num" inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} /></label>
          </div>
          <label className="label">출생연도<input className="num" inputMode="numeric" maxLength={4} value={birth} onChange={(e) => setBirth(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="예: 1998" /></label>
          <label className="label">{profile.pinHash ? '새 PIN (바꿀 때만)' : 'PIN 4자리 설정'}<input className="num" inputMode="numeric" maxLength={4} value={newPin} onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="••••" /></label>
          {profile.avatar && <button type="button" className="btn" onClick={() => setAvatar()}>프로필 사진 빼기</button>}
          <button type="button" className="btn btn-light" onClick={saveProfile}>Save</button>
          {profile.pinHash && <button type="button" className="btn btn-ghost" onClick={removePin}>PIN 잠금 끄기</button>}
        </div>
      )}

      {(FEATURES.titles || FEATURES.missions) && (
      <a href="#/titles" className="card between" style={{ textDecoration: 'none', border: '1px solid var(--line2)' }}>
        <span className="col" style={{ gap: 2 }}><span style={{ fontWeight: 700 }}>{FEATURES.missions ? '수식어·미션' : '수식어'}</span><span className="small muted">수식어 {tCount.got}/{TITLES.length}개{FEATURES.missions ? ` · 이번 주 미션 ${tCount.week}/${SPORTS.length * 3}` : ''}</span></span>
        <span className="muted">›</span>
      </a>
      )}

      <AthleteCard />

      <a href="#/connect" className="card between" style={{ textDecoration: 'none' }}>
        <span className="col" style={{ gap: 2 }}><span style={{ fontWeight: 600 }}>Watch · Health Connect</span><span className="small muted">{healthSupported() ? (healthConnected() ? '연결됨 · 와드 기록에 심박이 붙어요' : '삼성 헬스·가민 심박·칼로리 연결') : '플레이 스토어 앱에서 연결할 수 있어요'}</span></span>
        <span className="muted">›</span>
      </a>

      {googleReady() && (
        <section className="col" style={{ gap: 8 }}>
          <h2 className="h2">Google Account</h2>
          {profile.googleSub ? (
            <>
              <div className="card col" style={{ gap: 4 }}>
                <span style={{ fontWeight: 700 }}>{profile.googleEmail} 연결됨</span>
                <span className="small muted">마지막 구글 백업: {glb ? new Date(glb).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '아직 안 함'} · 기록을 저장하면 자동으로 백업돼요</span>
              </div>
              <div className="grid2">
                <button type="button" className="btn btn-primary" disabled={gBusy} onClick={gBackup}>지금 백업</button>
                <button type="button" className="btn" disabled={gBusy} onClick={gRestore}>구글에서 불러오기</button>
              </div>
              <button type="button" className="btn btn-ghost" onClick={gUnlink}>연결 끊기</button>
            </>
          ) : (
            <>
              <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>구글 계정을 연결하면 기록이 내 구글 드라이브의 숨김 폴더에 자동 백업되고, PIN을 잊어도 구글로 본인 확인해서 다시 정할 수 있어요. 폰을 바꿔도 구글로 불러오면 돼요.</p>
              <button type="button" className="btn btn-light" disabled={gBusy} onClick={gLink}>{gBusy ? '연결 중…' : 'Connect Google'}</button>
            </>
          )}
        </section>
      )}

      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">BACKUP</h2>
        <p className="small muted" style={{ margin: 0 }}>기록은 이 폰에만 있어요. 폰을 바꾸거나 앱을 지우기 전에 백업 파일을 iCloud나 구글 드라이브에 저장해 두세요.</p>
        <div className="card-accent small">마지막 백업: {lb ? new Date(lb).toLocaleDateString('ko-KR') : '아직 안 함'}</div>
        <button type="button" className="btn btn-primary" onClick={backup}>Back Up Now</button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>Restore Backup</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); e.target.value = ''; }} />
      </section>

      <section className="col" style={{ gap: 0 }}>
        <h2 className="h2" style={{ marginBottom: 4 }}>Profile</h2>
        {profiles.filter((p) => p.id !== profile.id).map((p) => (
          <button key={p.id} type="button" className="toggle-row" onClick={() => onSwitch(p.id!)}><span>{p.name}</span><span className="small muted">바꾸기 ›</span></button>
        ))}
        <button type="button" className="toggle-row" onClick={onNewProfile}><span>+ 새 프로필 만들기</span><span className="small muted">›</span></button>
        <button type="button" className="toggle-row" style={{ color: 'var(--accent-text)' }} onClick={deleteProfile}><span>이 프로필 지우기</span><span /></button>
      </section>
      <p className="small muted" style={{ textAlign: 'center', margin: 0 }}>ZONE5 · 서버 없이 이 폰에만 저장돼요</p>
    </main>
  );
}

