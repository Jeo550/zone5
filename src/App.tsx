import { FEATURES } from './lib/features';
import { createContext, useContext, useEffect, useState } from 'react';
import { liveQuery } from 'dexie';
import { db, dirtyAt, DIRTY_EVENT, type Profile } from './lib/db';
import { ProfileSetup, LockScreen } from './screens/Profile';
import { Home } from './screens/Home';
import { Record } from './screens/Record';
import { History } from './screens/History';
import { Share } from './screens/Share';
import { Workout } from './screens/Workout';
import { Settings } from './screens/Settings';
import { Titles } from './screens/Titles';
import { Nav } from './Nav';
import { driveBackup, hasToken, getToken } from './lib/google';
import { Timer } from './screens/Timer';
import { CrossFit } from './screens/CrossFit';
import { Hyrox, HyroxRace } from './screens/Hyrox';

export function useLive<T>(fn: () => Promise<T>, deps: unknown[], init: T): T {
  const [v, setV] = useState<T>(init);
  useEffect(() => {
    const sub = liveQuery(fn).subscribe({ next: setV, error: (e) => console.error(e) });
    return () => sub.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return v;
}

export interface Route { name: string; params: URLSearchParams }
function parseHash(): Route {
  const h = location.hash.replace(/^#\/?/, '');
  const [name, qs] = h.split('?');
  return { name: name || 'home', params: new URLSearchParams(qs || '') };
}
export function go(path: string) { location.hash = '#/' + path; }

interface Session { profile: Profile; toast: (msg: string) => void }
const Ctx = createContext<Session | null>(null);
export function useSession(): Session { const s = useContext(Ctx); if (!s) throw new Error('no session'); return s; }

const SESSION_KEY = 'zone5-unlocked';

export function App() {
  const [route, setRoute] = useState<Route>(parseHash());
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [activeId, setActiveId] = useState<number | null>(() => { try { return Number(localStorage.getItem('zone5-active')) || null; } catch { return null; } });
  const [unlocked, setUnlocked] = useState<boolean>(() => { try { return sessionStorage.getItem(SESSION_KEY) === '1'; } catch { return false; } });
  const [toastMsg, setToastMsg] = useState('');
  const [creating, setCreating] = useState(false);

  useEffect(() => { const f = () => setRoute(parseHash()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  useEffect(() => { const sub = liveQuery(() => db.profiles.toArray()).subscribe({ next: setProfiles }); return () => sub.unsubscribe(); }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [route.name]);

  const toast = (m: string) => { setToastMsg(m); setTimeout(() => setToastMsg(''), 2200); };
  const choose = (id: number) => { setActiveId(id); try { localStorage.setItem('zone5-active', String(id)); } catch { /* ignore */ } };
  const unlock = () => { setUnlocked(true); try { sessionStorage.setItem(SESSION_KEY, '1'); } catch { /* ignore */ } };

  // 구글 연결된 프로필: 기록이 바뀌면 (로그인이 살아 있을 때) 드라이브에 자동 백업.
  // 로그인이 끝났으면 바뀐 표시만 남고, 홈에서 한 번 눌러 백업하라고 알려 준다
  const linked = profiles?.find((p) => p.id === activeId)?.googleSub;
  useEffect(() => {
    if (!linked) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const soon = () => { clearTimeout(timer); timer = setTimeout(() => { if (dirtyAt() && hasToken()) getToken().then((t) => driveBackup(t)).catch(() => null); }, 3000); };
    soon();
    addEventListener(DIRTY_EVENT, soon);
    return () => { removeEventListener(DIRTY_EVENT, soon); clearTimeout(timer); };
  }, [linked]);

  if (profiles === null) return <div className="app" />;
  if (!profiles.length || creating) {
    return <div className="app"><ProfileSetup canCancel={profiles.length > 0} onCancel={() => setCreating(false)} onDone={(id) => { choose(id); unlock(); setCreating(false); go('home'); }} /></div>;
  }
  const profile = profiles.find((p) => p.id === activeId) || profiles[0];
  if (profile.pinHash && !unlocked) {
    return <div className="app"><LockScreen profiles={profiles} profile={profile} onSwitch={(id) => choose(id)} onNew={() => setCreating(true)} onUnlock={unlock} /></div>;
  }

  let screen;
  switch (route.name) {
    case 'record': screen = <Record editId={Number(route.params.get('id')) || undefined} date={route.params.get('d') || undefined} sport={route.params.get('s') || undefined} again={Number(route.params.get('again')) || undefined} resume={route.params.get('resume') === '1'} bench={route.params.get('bench') || undefined} plan={Number(route.params.get('plan')) || undefined} pre={route.params.get('pre') === '1'} key={route.params.toString()} />; break;
    case 'crossfit': screen = <CrossFit />; break;
    case 'hyrox': screen = FEATURES.hyrox ? <Hyrox /> : <Home />; break;
    case 'hyrox-race': screen = FEATURES.hyrox ? <HyroxRace /> : <Home />; break;
    case 'timer': screen = <Timer key={route.params.toString()} />; break;
    case 'history': screen = <History initial={route.params.get('d') || undefined} />; break;
    case 'workout': screen = <Workout id={Number(route.params.get('id'))} saved={route.params.get('saved') === '1'} key={route.params.toString()} />; break;
    case 'share': screen = <Share id={Number(route.params.get('id'))} />; break;
    case 'titles': screen = FEATURES.titles || FEATURES.missions ? <Titles /> : <Home />; break;
    case 'settings': screen = <Settings onNewProfile={() => setCreating(true)} onSwitch={(id) => { choose(id); setUnlocked(false); try { sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ } }} />; break;
    default: screen = <Home />;
  }
  return (
    <Ctx.Provider value={{ profile, toast }}>
      <div className="app">
        {screen}
        {route.name !== 'timer' && route.name !== 'hyrox-race' && <Nav current={route.name} />}
        {toastMsg && <div className="toast" role="status">{toastMsg}</div>}
      </div>
    </Ctx.Provider>
  );
}
