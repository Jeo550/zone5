import { useEffect, useState } from 'react';
import { db } from '../lib/db';
import { useSession } from '../App';
import { connectHealth, disconnectHealth, healthAuto, healthAvailable, healthConnected, healthSupported, maxHrOf, openHealthSettings, refreshHealthStatus, setHealthAuto } from '../lib/health';

// 설정 → CONNECT: 헬스 커넥트(삼성 헬스·가민 커넥트 등) 연결
export function Connect() {
  const { profile, toast } = useSession();
  const [avail, setAvail] = useState<{ ok: boolean; reason?: string } | null>(null);
  const [on, setOn] = useState(healthConnected());
  const [auto, setAuto] = useState(healthAuto());
  const [busy, setBusy] = useState(false);
  const ageMax = maxHrOf({ birthYear: profile.birthYear });
  const [mhr, setMhr] = useState(profile.maxHr ? String(profile.maxHr) : '');

  useEffect(() => { healthAvailable().then(setAvail); if (healthSupported()) refreshHealthStatus().then(setOn); }, []);

  const connect = async () => {
    setBusy(true);
    try { const ok = await connectHealth(); setOn(ok); toast(ok ? '연결했어요. 이제 와드 기록에 워치 심박이 붙어요' : '운동과 심박을 허용해야 연결돼요'); }
    catch (e) { toast((e as Error).message || '헬스 커넥트를 열지 못했어요'); }
    setBusy(false);
  };
  const disconnect = async () => { await disconnectHealth(); setOn(false); toast('연결을 껐어요. 권한까지 지우려면 헬스 커넥트 설정에서 ZONE5를 꺼 주세요'); };
  const toggleAuto = () => { setHealthAuto(!auto); setAuto(!auto); };
  const saveMax = async () => {
    const n = Number(mhr);
    if (mhr && !(n > 120 && n < 240)) { toast('최대 심박은 121~239 사이로 넣어 주세요'); return; }
    await db.profiles.update(profile.id!, { maxHr: mhr ? n : undefined });
    toast(mhr ? `최대 심박 ${n}으로 저장했어요` : `나이로 계산한 ${ageMax}을 써요`);
  };

  return (
    <main className="screen">
      <a href="#/settings" className="small muted" style={{ textDecoration: 'none', letterSpacing: '0.08em' }}>← PROFILE</a>
      <h1 className="h1">Connect</h1>

      <section className="card col" style={{ gap: 12 }}>
        <span className="h2" style={{ color: 'var(--text)' }}>Health Connect</span>
        <span className="small muted" style={{ lineHeight: 1.6 }}>삼성 헬스, 가민 커넥트 등 폰에 있는 운동 앱의 심박·칼로리를 와드 기록에 붙여요.</span>
        {!healthSupported() ? (
          <div className="card-accent small" style={{ lineHeight: 1.6 }}>플레이 스토어에서 받은 ZONE5 앱(안드로이드)에서만 쓸 수 있어요. 웹 브라우저에서는 워치 기록을 읽을 수 없어요.</div>
        ) : avail && !avail.ok ? (
          <>
            <div className="card-accent small">{avail.reason}</div>
            <button type="button" className="btn btn-light" onClick={openHealthSettings}>Open Health Connect</button>
          </>
        ) : on ? (
          <>
            <div className="between"><span style={{ fontWeight: 600 }}>연결됨</span><span className="small" style={{ color: 'var(--accent-text)', letterSpacing: '0.14em', fontWeight: 600 }}>ON</span></div>
            <div className="grid2">
              <button type="button" className="btn" onClick={openHealthSettings}>권한 관리</button>
              <button type="button" className="btn" onClick={disconnect}>연결 끄기</button>
            </div>
          </>
        ) : (
          <button type="button" className="btn btn-light" disabled={busy || !avail} onClick={connect}>{busy ? '여는 중…' : 'Connect'}</button>
        )}
      </section>

      {healthSupported() && (
        <section className="col" style={{ gap: 0 }}>
          <button type="button" className="toggle-row" role="switch" aria-checked={auto} onClick={toggleAuto}>
            <span>와드 저장 시 자동으로 붙이기</span>
            <span className="hc-switch" data-on={auto || undefined} aria-hidden="true" />
          </button>
          <label className="toggle-row" style={{ gap: 12 }}>
            <span className="col" style={{ gap: 2 }}><span>최대 심박</span><span className="small muted">비우면 나이로 계산 ({ageMax})</span></span>
            <span className="row" style={{ gap: 6 }}>
              <input className="num" inputMode="numeric" maxLength={3} value={mhr} placeholder={String(ageMax)} onChange={(e) => setMhr(e.target.value.replace(/\D/g, '').slice(0, 3))} style={{ width: 76, minHeight: 40, textAlign: 'center' }} aria-label="최대 심박" />
              <button type="button" className="btn" style={{ minHeight: 40 }} onClick={saveMax}>Save</button>
            </span>
          </label>
        </section>
      )}

      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">워치 앱에서 먼저 켜 주세요</h2>
        <div className="small muted" style={{ lineHeight: 1.7 }}>
          <b style={{ color: 'var(--text2)' }}>삼성 헬스</b>: 삼성 헬스 → 설정 → 헬스 커넥트 → 데이터 공유 허용<br />
          <b style={{ color: 'var(--text2)' }}>가민</b>: 가민 커넥트 앱 → 더 보기 → 설정 → 연결된 앱 → 헬스 커넥트 켜기<br />
          워치 운동은 워치가 폰과 동기화된 뒤에 보여요. 몇 분 걸릴 수 있어요.
        </div>
      </section>

      <p className="small muted" style={{ margin: 0, lineHeight: 1.6 }}>읽는 것: 운동, 심박, 칼로리. 읽기만 하고 쓰지 않아요. 데이터는 이 폰 안에서만 쓰고 밖으로 보내지 않아요.</p>
    </main>
  );
}
