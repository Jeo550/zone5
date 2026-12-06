import { Capacitor } from '@capacitor/core';
import { db, exportBackup, importBackup } from './db';

// 서버 없이 구글 로그인 + 구글 드라이브 '앱 전용 숨김 폴더(appDataFolder)'에 백업.
// 클라이언트 ID는 비밀이 아니다 (브라우저에 노출되는 값).
export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '954994066830-5stj482oe6ngenhcrl5go9lf68d184ao.apps.googleusercontent.com';
export const googleReady = () => !!GOOGLE_CLIENT_ID;

const SCOPE = 'openid email https://www.googleapis.com/auth/drive.appdata';
const FILE = 'zone5-backup.json';
const TOKEN_KEY = 'zone5-gtoken';
export const GBACKUP_KEY = 'zone5-last-gbackup';

interface TokenResp { access_token?: string; expires_in?: number; error?: string }
interface GIS { accounts: { oauth2: { initTokenClient: (c: { client_id: string; scope: string; prompt?: string; login_hint?: string; callback: (r: TokenResp) => void; error_callback?: (e: { type: string }) => void }) => { requestAccessToken: (o?: { prompt?: string; login_hint?: string }) => void } } } }

let loading: Promise<GIS> | null = null;
function loadGis(): Promise<GIS> {
  const w = window as unknown as { google?: GIS };
  if (w.google?.accounts?.oauth2) return Promise.resolve(w.google);
  if (!loading) {
    loading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
      s.onload = () => res((window as unknown as { google: GIS }).google);
      s.onerror = () => { loading = null; rej(new Error('구글 로그인을 불러오지 못했어요. 인터넷 연결을 확인해 주세요.')); };
      document.head.appendChild(s);
    });
  }
  return loading;
}

function cachedToken(): string | null {
  try { const t = JSON.parse(sessionStorage.getItem(TOKEN_KEY) || 'null'); if (t && t.exp > Date.now() + 60000) return t.token; } catch { /* ignore */ }
  return null;
}
export const hasToken = () => !!cachedToken();

// 버튼을 누른 직후에 불러야 팝업이 막히지 않는다
export async function getToken(hint?: string, forcePick = false): Promise<string> {
  const c = forcePick ? null : cachedToken();
  if (c) return c;
  if (Capacitor.isNativePlatform()) return nativeToken(forcePick);
  const g = await loadGis();
  return new Promise((res, rej) => {
    const client = g.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID, scope: SCOPE, login_hint: hint,
      callback: (r) => {
        if (!r.access_token) { rej(new Error(r.error === 'access_denied' ? '구글 권한을 허용해야 해요.' : '구글 로그인에 실패했어요.')); return; }
        try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.access_token, exp: Date.now() + (r.expires_in || 3600) * 1000 })); } catch { /* ignore */ }
        res(r.access_token);
      },
      error_callback: (e) => rej(new Error(e.type === 'popup_closed' ? '로그인 창이 닫혔어요.' : '구글 로그인 창을 열 수 없어요. 팝업 차단을 확인해 주세요.'))
    });
    client.requestAccessToken({ prompt: forcePick ? 'select_account' : '', login_hint: hint });
  });
}

// 플레이 스토어 앱(Capacitor) 안: 구글이 웹뷰 로그인을 막아서 안드로이드 기본 구글 로그인을 씀
let nativeInit: Promise<void> | null = null;
async function nativeToken(forcePick: boolean): Promise<string> {
  const { SocialLogin } = await import('@capgo/capacitor-social-login');
  if (!nativeInit) nativeInit = SocialLogin.initialize({ google: { webClientId: GOOGLE_CLIENT_ID, mode: 'online' } }).catch((e) => { nativeInit = null; throw e; });
  await nativeInit;
  let r;
  try { r = await SocialLogin.login({ provider: 'google', options: { scopes: ['https://www.googleapis.com/auth/drive.appdata'], forcePrompt: forcePick } }); }
  catch { throw new Error('구글 로그인이 취소됐거나 실패했어요.'); }
  const res = r.result as { accessToken?: { token: string } | null };
  const token = res.accessToken?.token;
  if (!token) throw new Error('구글 드라이브 권한을 허용해야 해요.');
  try { sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token, exp: Date.now() + 3300 * 1000 })); } catch { /* ignore */ }
  return token;
}

export function signOutGoogle() { try { sessionStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ } }

async function api(token: string, url: string, init: RequestInit = {}): Promise<Response> {
  const r = await fetch(url, { ...init, headers: { ...(init.headers || {}), Authorization: 'Bearer ' + token } });
  if (r.status === 401) { signOutGoogle(); throw new Error('구글 로그인이 만료됐어요. 다시 눌러 주세요.'); }
  if (!r.ok) throw new Error('구글 드라이브 요청이 실패했어요 (' + r.status + ')');
  return r;
}

export async function whoAmI(token: string): Promise<{ sub: string; email: string }> {
  const r = await api(token, 'https://www.googleapis.com/oauth2/v3/userinfo');
  const j = await r.json();
  return { sub: j.sub, email: j.email };
}

async function findFile(token: string): Promise<{ id: string; modifiedTime: string } | null> {
  const q = encodeURIComponent(`name='${FILE}'`);
  const r = await api(token, `https://www.googleapis.com/drive/v3/files?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&pageSize=1`);
  const j = await r.json();
  return j.files?.[0] || null;
}

export async function driveBackup(token: string): Promise<void> {
  const body = await (await exportBackup()).text();
  const f = await findFile(token);
  if (f) {
    await api(token, `https://www.googleapis.com/upload/drive/v3/files/${f.id}?uploadType=media`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  } else {
    const boundary = 'zone5' + Date.now();
    const meta = JSON.stringify({ name: FILE, parents: ['appDataFolder'] });
    const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    await api(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body: multipart });
  }
  try { localStorage.setItem(GBACKUP_KEY, String(Date.now())); } catch { /* ignore */ }
}

export async function driveInfo(token: string): Promise<{ modifiedTime: string } | null> {
  return findFile(token);
}

export async function driveRestore(token: string): Promise<{ profiles: number; workouts: number } | null> {
  const f = await findFile(token);
  if (!f) return null;
  const r = await api(token, `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media`);
  return importBackup(await r.text());
}

export function lastGoogleBackup(): number { try { return Number(localStorage.getItem(GBACKUP_KEY)) || 0; } catch { return 0; } }

// 프로필에 구글 계정 연결 (아이디 = 구글 계정)
export async function linkProfile(profileId: number, token: string): Promise<string> {
  const me = await whoAmI(token);
  await db.profiles.update(profileId, { googleSub: me.sub, googleEmail: me.email });
  return me.email;
}

export function maskEmail(e?: string): string {
  if (!e) return '';
  const [u, d] = e.split('@');
  return (u.length <= 2 ? u[0] + '*' : u.slice(0, 2) + '*'.repeat(Math.min(4, u.length - 2))) + '@' + d;
}
