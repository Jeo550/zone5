import { db, DIRTY_KEY, dirtyAt, exportBackup, importBackup, mergeBackup } from './db';

// 서버 없이 구글 로그인 + 구글 드라이브 '앱 전용 숨김 폴더(appDataFolder)'에 백업.
// 클라이언트 ID는 비밀이 아니다 (브라우저에 노출되는 값).
export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '954994066830-5stj482oe6ngenhcrl5go9lf68d184ao.apps.googleusercontent.com';
export const googleReady = () => !!GOOGLE_CLIENT_ID;

const SCOPE = 'openid email https://www.googleapis.com/auth/drive.appdata';
const FILE = 'zone5-backup.json';
const TOKEN_KEY = 'zone5-gtoken';
export const GBACKUP_KEY = 'zone5-last-gbackup';
const GSTAMP_KEY = 'zone5-gbackup-stamp'; // 이 폰이 마지막으로 올렸거나 불러온 드라이브 파일의 수정 시각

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

const readFile = async (token: string, id: string) => (await api(token, `https://www.googleapis.com/drive/v3/files/${id}?alt=media`)).text();
function markSynced(modifiedTime: string, dirty: string | null) {
  try {
    localStorage.setItem(GBACKUP_KEY, String(Date.now()));
    if (modifiedTime) localStorage.setItem(GSTAMP_KEY, modifiedTime);
    if (dirtyAt() === dirty) localStorage.removeItem(DIRTY_KEY); // 올리는 사이에 바뀐 게 있으면 다음에 또 올린다
  } catch { /* ignore */ }
}
// 드라이브에 있는 백업이 이 폰에서 올린 그대로인지
function isOurs(modifiedTime: string): boolean {
  try {
    const stamp = localStorage.getItem(GSTAMP_KEY);
    if (stamp) return stamp === modifiedTime;
    return Math.abs(new Date(modifiedTime).getTime() - lastGoogleBackup()) < 120000; // 시각을 안 적던 예전 버전에서 올린 것
  } catch { return false; }
}

/**
 * 드라이브에 백업. 드라이브 백업이 이 폰에서 올린 게 아니면(새 폰, 다른 폰, 앱을 지웠다 다시 깐 경우)
 * 덮어쓰기 전에 그 기록을 먼저 이 폰에 합친다. 합친 기록 수를 돌려준다.
 */
let running: Promise<number> | null = null;
export function driveBackup(token: string, alwaysMerge = false): Promise<number> {
  const next = (running || Promise.resolve(0)).catch(() => 0).then(() => backupNow(token, alwaysMerge));
  running = next;
  return next;
}
async function backupNow(token: string, alwaysMerge: boolean): Promise<number> {
  const f = await findFile(token);
  let merged = 0;
  if (f && (alwaysMerge || !isOurs(f.modifiedTime) || (await db.workouts.count()) === 0)) merged = await mergeBackup(await readFile(token, f.id));
  const dirty = dirtyAt();
  const body = await (await exportBackup()).text();
  let r: Response;
  if (f) {
    r = await api(token, `https://www.googleapis.com/upload/drive/v3/files/${f.id}?uploadType=media&fields=modifiedTime`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body });
  } else {
    const boundary = 'zone5' + Date.now();
    const meta = JSON.stringify({ name: FILE, parents: ['appDataFolder'] });
    const multipart = `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: application/json\r\n\r\n${body}\r\n--${boundary}--`;
    r = await api(token, 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=modifiedTime', { method: 'POST', headers: { 'Content-Type': 'multipart/related; boundary=' + boundary }, body: multipart });
  }
  markSynced((await r.json()).modifiedTime, dirty);
  return merged;
}

export async function driveInfo(token: string): Promise<{ modifiedTime: string } | null> {
  return findFile(token);
}

export async function driveRestore(token: string): Promise<{ profiles: number; workouts: number } | null> {
  const f = await findFile(token);
  if (!f) return null;
  const r = await importBackup(await readFile(token, f.id));
  markSynced(f.modifiedTime, dirtyAt());
  return r;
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
