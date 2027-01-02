import { FEATURES } from '../lib/features';
import { useRef, useState } from 'react';
import { InstallCard } from '../Install';
import { db, hashPin, importBackup, type Profile } from '../lib/db';
import { Logo } from '../Logo';
import { Avatar } from '../Avatar';
import { driveRestore, getToken, googleReady, maskEmail, whoAmI } from '../lib/google';

function PinPad({ onDigit, onDelete }: { onDigit: (d: string) => void; onDelete: () => void }) {
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  return (
    <div className="pinpad">
      {keys.map((k, i) => k === '' ? <span key={i} /> : k === 'del'
        ? <button key={i} type="button" className="blank" aria-label="지우기" onClick={onDelete}><svg aria-hidden="true" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 5H9l-6 7 6 7h12z" /><path d="M17 9l-6 6M11 9l6 6" /></svg></button>
        : <button key={i} type="button" onClick={() => onDigit(k)}>{k}</button>)}
    </div>
  );
}

function Dots({ n }: { n: number }) {
  return <div className="pin-dots" aria-label={`${n}자리 입력됨`}>{[0, 1, 2, 3].map((i) => <span key={i} className={i < n ? 'on' : ''} />)}</div>;
}

export const validYear = (s: string) => { const y = Number(s); return y >= 1930 && y <= new Date().getFullYear() - 10 ? y : undefined; };

export function ProfileSetup({ onDone, canCancel, onCancel }: { onDone: (id: number) => void; canCancel: boolean; onCancel: () => void }) {
  const [step, setStep] = useState<'form' | 'pin' | 'pin2'>('form');
  const [name, setName] = useState('');
  const [box, setBox] = useState('');
  const [gender, setGender] = useState<'m' | 'f'>('m');
  const [weight, setWeight] = useState('');
  const [birth, setBirth] = useState('');
  const [lock, setLock] = useState(true);
  const [pin, setPin] = useState('');
  const [pin1, setPin1] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async (pinValue?: string) => {
    const p: Profile = { name: name.trim() || '나', box: box.trim(), gender, weight: Number(weight) || undefined, birthYear: validYear(birth), createdAt: Date.now() };
    if (pinValue) p.pinHash = await hashPin(pinValue);
    const id = await db.profiles.add(p);
    onDone(id as number);
  };

  const digit = (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next); setErr('');
    if (next.length === 4) {
      if (step === 'pin') { setPin1(next); setPin(''); setStep('pin2'); }
      else if (next === pin1) save(next);
      else { setErr('PIN이 달라요. 처음부터 다시 입력해 주세요.'); setTimeout(() => { setPin(''); setPin1(''); setStep('pin'); }, 600); }
    }
  };

  const restore = async (f: File) => {
    try { const r = await importBackup(await f.text()); alertless(`기록 ${r.workouts}개를 불러왔어요.`); location.reload(); }
    catch (e) { setErr((e as Error).message); }
  };
  const alertless = (m: string) => setErr(m);
  const restoreGoogle = async () => {
    setErr('');
    try {
      const token = await getToken(undefined, true);
      const r = await driveRestore(token);
      if (!r) { setErr('이 구글 계정에는 ZONE5 백업이 없어요.'); return; }
      setErr(`기록 ${r.workouts}개를 불러왔어요.`); setTimeout(() => location.reload(), 600);
    } catch (e) { setErr((e as Error).message); }
  };

  if (step !== 'form') {
    return (
      <div className="screen" style={{ alignItems: 'center', gap: 24, paddingTop: 80 }}>
        <Logo h={56} mark />
        <p style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{step === 'pin' ? 'PIN 4자리를 정해 주세요' : '한 번 더 입력해 주세요'}</p>
        <Dots n={pin.length} />
        {err && <p className="small" style={{ margin: 0, color: 'var(--accent-text)' }}>{err}</p>}
        <PinPad onDigit={digit} onDelete={() => setPin(pin.slice(0, -1))} />
        <button type="button" className="btn-ghost btn" onClick={() => { setStep('form'); setPin(''); }}>뒤로</button>
      </div>
    );
  }

  return (
    <form className="screen" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 48px)', paddingBottom: 40 }} onSubmit={(e) => { e.preventDefault(); if (lock) setStep('pin'); else save(); }}>
      <div className="col" style={{ gap: 18 }}>
        <Logo h={96} mark />
        <Logo h={24} />
      </div>
      <InstallCard />
      <div className="col" style={{ gap: 4 }}>
        <h1 className="h1" style={{ fontSize: 22 }}>프로필 만들기</h1>
        <p className="small muted" style={{ margin: 0 }}>가입 없이 이 폰 안에만 저장돼요.</p>
      </div>
      <label className="label">Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: Jay" autoComplete="nickname" required style={{ fontWeight: 600, fontSize: 17 }} /></label>
      <label className="label">Box (optional)<input value={box} onChange={(e) => setBox(e.target.value)} placeholder="예: 크로스핏 OO" /></label>
      <div className="grid2">
        <div className="label">Gender
          <div className="seg" role="group" aria-label="성별">
            <button type="button" aria-pressed={gender === 'm'} onClick={() => setGender('m')}>Male</button>
            <button type="button" aria-pressed={gender === 'f'} onClick={() => setGender('f')}>Female</button>
          </div>
        </div>
        <label className="label">Bodyweight (kg)<input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="예: 75" className="num" /></label>
      </div>
      <label className="label">{FEATURES.averages ? '출생연도 (선택, 같은 나이대 평균과 비교할 때 써요)' : 'Birth Year'}<input inputMode="numeric" maxLength={4} value={birth} onChange={(e) => setBirth(e.target.value.replace(/\D/g, '').slice(0, 4))} placeholder="예: 1998" className="num" /></label>
      <button type="button" className="toggle-row card" style={{ padding: '0 14px', border: '1px solid var(--line2)' }} aria-pressed={lock} onClick={() => setLock(!lock)}>
        <span className="col" style={{ gap: 0 }}><span style={{ fontWeight: 600 }}>PIN으로 잠그기</span><span className="small muted">다른 사람이 내 기록을 못 열게</span></span>
        <span className={'box' + (lock ? ' on' : '')} aria-hidden="true">{lock && '✓'}</span>
      </button>
      {err && <p className="small" style={{ margin: 0, color: 'var(--accent-text)' }}>{err}</p>}
      <button type="submit" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }}>시작하기</button>
      {canCancel
        ? <button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button>
        : <>
            {googleReady() && <button type="button" className="btn" onClick={restoreGoogle}>구글 계정에서 기록 불러오기</button>}
            <button type="button" className="btn btn-ghost" style={{ textDecoration: 'underline' }} onClick={() => fileRef.current?.click()}>백업 파일에서 불러오기</button>
          </>}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); }} />
    </form>
  );
}

export function LockScreen({ profiles, profile, onUnlock, onSwitch, onNew }: { profiles: Profile[]; profile: Profile; onUnlock: () => void; onSwitch: (id: number) => void; onNew: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [mode, setMode] = useState<'enter' | 'forgot' | 'new1' | 'new2'>('enter');
  const [first, setFirst] = useState('');
  const [busy, setBusy] = useState(false);
  const linked = !!profile.googleSub;

  const digit = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next); setErr('');
    if (next.length < 4) return;
    if (mode === 'enter') {
      if ((await hashPin(next)) === profile.pinHash) onUnlock();
      else { setErr('PIN이 맞지 않아요.'); setTimeout(() => setPin(''), 400); }
    } else if (mode === 'new1') { setFirst(next); setPin(''); setMode('new2'); }
    else if (mode === 'new2') {
      if (next === first) { await db.profiles.update(profile.id!, { pinHash: await hashPin(next) }); onUnlock(); }
      else { setErr('PIN이 달라요. 처음부터 다시 정해 주세요.'); setTimeout(() => { setPin(''); setFirst(''); setMode('new1'); }, 600); }
    }
  };

  // 구글로 본인 확인 → 새 PIN
  const verifyGoogle = async () => {
    setBusy(true); setErr('');
    try {
      const token = await getToken(profile.googleEmail, true);
      const me = await whoAmI(token);
      if (me.sub !== profile.googleSub) { setErr(`이 프로필에 연결된 계정(${maskEmail(profile.googleEmail)})이 아니에요.`); return; }
      setPin(''); setMode('new1');
    } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  };
  const resetProfile = async () => {
    if (!confirm(`${profile.name} 프로필과 기록을 모두 지우고 새로 시작할까요? 되돌릴 수 없어요.`)) return;
    await db.transaction('rw', db.profiles, db.workouts, db.plans, async () => { await db.workouts.where('profileId').equals(profile.id!).delete(); await db.plans.where('profileId').equals(profile.id!).delete(); await db.profiles.delete(profile.id!); });
    await db.drafts.where('key').startsWith(profile.id + ':').delete();
    location.reload();
  };

  if (mode === 'forgot') {
    return (
      <div className="screen" style={{ gap: 16, paddingTop: 60 }}>
        <Logo h={56} mark />
        <h1 className="h1" style={{ fontSize: 22 }}>Forgot PIN</h1>
        {linked ? (
          <>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>이 프로필은 구글 계정 <b style={{ color: 'var(--text)' }}>{maskEmail(profile.googleEmail)}</b>에 연결돼 있어요. 같은 계정으로 로그인하면 기록은 그대로 두고 새 PIN을 정할 수 있어요.</p>
            <button type="button" className="btn btn-light" disabled={busy} onClick={verifyGoogle}>{busy ? '확인 중…' : '구글로 본인 확인'}</button>
          </>
        ) : (
          <>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>이 프로필은 구글 계정에 연결돼 있지 않아서 PIN을 되찾을 수 없어요. 기록은 이 폰에만 있어서 저희도 볼 수 없어요.</p>
            <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>백업 파일이 있으면 새 프로필 화면에서 불러올 수 있어요. 앞으로는 내 정보에서 구글 계정을 연결해 두세요.</p>
            <button type="button" className="btn" onClick={resetProfile} style={{ color: 'var(--accent-text)' }}>이 프로필 지우고 새로 시작</button>
          </>
        )}
        {err && <p className="small" style={{ margin: 0, color: 'var(--accent-text)' }}>{err}</p>}
        <button type="button" className="btn btn-ghost" onClick={() => { setMode('enter'); setErr(''); }}>PIN 다시 입력하기</button>
      </div>
    );
  }

  return (
    <div className="screen" style={{ alignItems: 'center', gap: 22, paddingTop: 70 }}>
      <Logo h={56} mark />
      <div className="col" style={{ alignItems: 'center', gap: 6 }}>
        <Avatar p={profile} size={64} />
        <p style={{ margin: 0, fontSize: 17, fontWeight: 600 }}>{profile.name}</p>
        {linked && mode === 'enter' && <p className="small muted" style={{ margin: 0 }}>{maskEmail(profile.googleEmail)}</p>}
        <p className="small muted" style={{ margin: 0 }}>{mode === 'enter' ? 'PIN 4자리를 입력하세요' : mode === 'new1' ? '새 PIN 4자리를 정해 주세요' : '한 번 더 입력해 주세요'}</p>
      </div>
      <Dots n={pin.length} />
      {err && <p className="small" style={{ margin: 0, color: 'var(--accent-text)' }}>{err}</p>}
      <PinPad onDigit={digit} onDelete={() => setPin(pin.slice(0, -1))} />
      {mode === 'enter' && <button type="button" className="btn btn-ghost" style={{ minHeight: 36 }} onClick={() => { setPin(''); setErr(''); setMode('forgot'); }}>Forgot PIN</button>}
      <div className="chips" style={{ justifyContent: 'center' }}>
        {profiles.filter((p) => p.id !== profile.id).map((p) => <button key={p.id} type="button" className="chip" onClick={() => { setPin(''); onSwitch(p.id!); }}>{p.name}(으)로 바꾸기</button>)}
        <button type="button" className="chip" onClick={onNew}>+ 새 프로필</button>
      </div>
    </div>
  );
}
