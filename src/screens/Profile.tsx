import { useRef, useState } from 'react';
import { InstallCard } from '../Install';
import { db, hashPin, importBackup, type Profile } from '../lib/db';

function Logo({ size }: { size: number }) {
  return <p className="logo" style={{ margin: 0, fontSize: size, lineHeight: 0.9 }}>ZONE<b>5</b></p>;
}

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

export function ProfileSetup({ onDone, canCancel, onCancel }: { onDone: (id: number) => void; canCancel: boolean; onCancel: () => void }) {
  const [step, setStep] = useState<'form' | 'pin' | 'pin2'>('form');
  const [name, setName] = useState('');
  const [box, setBox] = useState('');
  const [gender, setGender] = useState<'m' | 'f'>('m');
  const [weight, setWeight] = useState('');
  const [lock, setLock] = useState(true);
  const [pin, setPin] = useState('');
  const [pin1, setPin1] = useState('');
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const save = async (pinValue?: string) => {
    const p: Profile = { name: name.trim() || '나', box: box.trim(), gender, weight: Number(weight) || undefined, createdAt: Date.now() };
    if (pinValue) p.pinHash = await hashPin(pinValue);
    const id = await db.profiles.add(p);
    onDone(id as number);
  };

  const digit = (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next); setErr('');
    if (next.length === 4) {
      if (step === 'pin') { setPin1(next); setTimeout(() => { setPin(''); setStep('pin2'); }, 150); }
      else if (next === pin1) save(next);
      else { setErr('PIN이 달라요. 처음부터 다시 입력해 주세요.'); setTimeout(() => { setPin(''); setPin1(''); setStep('pin'); }, 600); }
    }
  };

  const restore = async (f: File) => {
    try { const r = await importBackup(await f.text()); alertless(`기록 ${r.workouts}개를 불러왔어요.`); location.reload(); }
    catch (e) { setErr((e as Error).message); }
  };
  const alertless = (m: string) => setErr(m);

  if (step !== 'form') {
    return (
      <div className="screen" style={{ alignItems: 'center', gap: 24, paddingTop: 80 }}>
        <Logo size={40} />
        <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{step === 'pin' ? 'PIN 4자리를 정해 주세요' : '한 번 더 입력해 주세요'}</p>
        <Dots n={pin.length} />
        {err && <p className="small" style={{ margin: 0, color: 'var(--accent-text)' }}>{err}</p>}
        <PinPad onDigit={digit} onDelete={() => setPin(pin.slice(0, -1))} />
        <button type="button" className="btn-ghost btn" onClick={() => { setStep('form'); setPin(''); }}>뒤로</button>
      </div>
    );
  }

  return (
    <form className="screen" style={{ paddingTop: 'calc(env(safe-area-inset-top) + 48px)', paddingBottom: 40 }} onSubmit={(e) => { e.preventDefault(); if (lock) setStep('pin'); else save(); }}>
      <Logo size={64} />
      <InstallCard />
      <div className="col" style={{ gap: 4 }}>
        <h1 className="h1" style={{ fontSize: 22 }}>프로필 만들기</h1>
        <p className="small muted" style={{ margin: 0 }}>가입 없이 이 폰 안에만 저장돼요.</p>
      </div>
      <label className="label">닉네임<input value={name} onChange={(e) => setName(e.target.value)} placeholder="예: Jay" autoComplete="nickname" required style={{ fontWeight: 700, fontSize: 17 }} /></label>
      <label className="label">소속 박스 (선택)<input value={box} onChange={(e) => setBox(e.target.value)} placeholder="예: 크로스핏 OO" /></label>
      <div className="grid2">
        <div className="label">성별 (하이록스 무게 기준)
          <div className="seg" role="group" aria-label="성별">
            <button type="button" aria-pressed={gender === 'm'} onClick={() => setGender('m')}>남</button>
            <button type="button" aria-pressed={gender === 'f'} onClick={() => setGender('f')}>여</button>
          </div>
        </div>
        <label className="label">체중 kg (선택)<input inputMode="decimal" value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="예: 75" className="num" /></label>
      </div>
      <button type="button" className="toggle-row card" style={{ padding: '0 14px', border: '1px solid var(--line2)' }} aria-pressed={lock} onClick={() => setLock(!lock)}>
        <span className="col" style={{ gap: 0 }}><span style={{ fontWeight: 700 }}>PIN으로 잠그기</span><span className="small muted">다른 사람이 내 기록을 못 열게</span></span>
        <span className={'box' + (lock ? ' on' : '')} aria-hidden="true">{lock && '✓'}</span>
      </button>
      {err && <p className="small" style={{ margin: 0, color: 'var(--accent-text)' }}>{err}</p>}
      <button type="submit" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }}>시작하기</button>
      {canCancel
        ? <button type="button" className="btn btn-ghost" onClick={onCancel}>취소</button>
        : <button type="button" className="btn btn-ghost" style={{ textDecoration: 'underline' }} onClick={() => fileRef.current?.click()}>백업 파일에서 불러오기</button>}
      <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) restore(f); }} />
    </form>
  );
}

export function LockScreen({ profiles, profile, onUnlock, onSwitch, onNew }: { profiles: Profile[]; profile: Profile; onUnlock: () => void; onSwitch: (id: number) => void; onNew: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const digit = async (d: string) => {
    const next = (pin + d).slice(0, 4);
    setPin(next); setErr('');
    if (next.length === 4) {
      if ((await hashPin(next)) === profile.pinHash) onUnlock();
      else { setErr('PIN이 맞지 않아요.'); setTimeout(() => setPin(''), 400); }
    }
  };
  return (
    <div className="screen" style={{ alignItems: 'center', gap: 22, paddingTop: 70 }}>
      <Logo size={40} />
      <div className="col" style={{ alignItems: 'center', gap: 6 }}>
        <span style={{ width: 64, height: 64, borderRadius: '50%', background: '#222', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 24, fontWeight: 700 }}>{profile.name.slice(0, 1).toUpperCase()}</span>
        <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{profile.name}</p>
        <p className="small muted" style={{ margin: 0 }}>PIN 4자리를 입력하세요</p>
      </div>
      <Dots n={pin.length} />
      {err && <p className="small" style={{ margin: 0, color: 'var(--accent-text)' }}>{err}</p>}
      <PinPad onDigit={digit} onDelete={() => setPin(pin.slice(0, -1))} />
      <div className="chips" style={{ justifyContent: 'center' }}>
        {profiles.filter((p) => p.id !== profile.id).map((p) => <button key={p.id} type="button" className="chip" onClick={() => { setPin(''); onSwitch(p.id!); }}>{p.name}(으)로 바꾸기</button>)}
        <button type="button" className="chip" onClick={onNew}>+ 새 프로필</button>
      </div>
    </div>
  );
}
