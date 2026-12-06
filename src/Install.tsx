import { useEffect, useState } from 'react';

// 크롬이 주는 설치 이벤트를 앱 시작 때부터 잡아 둔다
interface BIPEvent extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
let deferred: BIPEvent | null = null;
const listeners = new Set<() => void>();
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; listeners.forEach((f) => f()); });
addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });

const ua = navigator.userAgent;
const isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isAndroid = /Android/i.test(ua);
const isKakao = /KAKAOTALK/i.test(ua);
const inApp = isKakao || /Instagram|FBAN|FBAV|NAVER\(|Line\/|DaumApps|everytimeApp|; wv\)/i.test(ua);
const isSamsung = /SamsungBrowser/i.test(ua);

export function isStandalone(): boolean {
  return matchMedia('(display-mode: standalone)').matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
}

// 안드로이드 카톡 인앱 브라우저면 바로 크롬(기본 브라우저)으로 넘긴다
let tried = false;
try { tried = sessionStorage.getItem('zone5-ext') === '1'; sessionStorage.setItem('zone5-ext', '1'); } catch { /* ignore */ }
if (isKakao && isAndroid && !tried) {
  location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href);
}

function openInChrome() {
  if (isKakao) { location.href = 'kakaotalk://web/openExternal?url=' + encodeURIComponent(location.href); return; }
  const u = location.href.replace(/^https?:\/\//, '');
  location.href = `intent://${u}#Intent;scheme=https;package=com.android.chrome;end`;
}

// 홈 안내 카드는 한 번에 하나만: 설치 카드가 보일 상태인지 (설치 안 됨 + 이번에 닫지 않음)
export function installCardWanted(): boolean {
  try { if (sessionStorage.getItem('zone5-install-hide') === '1') return false; } catch { /* ignore */ }
  return !isStandalone();
}

export function InstallCard() {
  const [, force] = useState(0);
  const [hidden, setHidden] = useState(() => { try { return sessionStorage.getItem('zone5-install-hide') === '1'; } catch { return false; } });
  useEffect(() => { const f = () => force((x) => x + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  if (isStandalone() || hidden) return null;

  const hide = () => { setHidden(true); try { sessionStorage.setItem('zone5-install-hide', '1'); } catch { /* ignore */ } };
  const install = async () => { if (!deferred) return; await deferred.prompt(); deferred = null; force((x) => x + 1); };

  let title = '앱으로 설치하면 더 편해요';
  let body: React.ReactNode;
  let action: React.ReactNode = null;
  if (inApp) {
    title = '이 창에서는 설치가 안 돼요';
    body = isIOS
      ? <>오른쪽 아래 <b>⋯</b> 또는 <b>공유</b>를 눌러 <b>Safari로 열기</b>를 한 다음 설치하세요.</>
      : <>크롬으로 열어야 앱으로 설치할 수 있어요.</>;
    if (isAndroid) action = <button type="button" className="btn btn-light" style={{ minHeight: 40 }} onClick={openInChrome}>크롬으로 열기</button>;
  } else if (deferred) {
    body = '홈 화면에 아이콘이 생기고 주소창 없이 열려요.';
    action = <button type="button" className="btn btn-primary" style={{ minHeight: 40 }} onClick={install}>앱 설치</button>;
  } else if (isIOS) {
    body = <>Safari 아래쪽 <b>공유 버튼</b> → <b>홈 화면에 추가</b>를 누르세요.</>;
  } else if (isAndroid) {
    body = isSamsung
      ? <>아래쪽 <b>≡ 메뉴</b> → <b>현재 페이지 추가</b> → <b>홈 화면</b>을 누르세요.</>
      : <>오른쪽 위 <b>⋮ 메뉴</b> → <b>홈 화면에 추가</b> → <b>설치</b>를 누르세요.</>;
  } else {
    body = '휴대폰으로 이 주소를 열어 홈 화면에 추가하세요.';
  }

  return (
    <div className="card col" style={{ gap: 8, border: '1px solid var(--line2)' }}>
      <div className="between">
        <span style={{ fontWeight: 600 }}>{title}</span>
        <button type="button" className="btn-ghost btn" style={{ minHeight: 32, padding: '0 4px' }} aria-label="닫기" onClick={hide}>✕</button>
      </div>
      <span className="small muted" style={{ lineHeight: 1.5 }}>{body}</span>
      {action}
    </div>
  );
}
