const I = {
  home: <path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" />,
  history: <><rect x="4" y="5" width="16" height="16" rx="2" /><path d="M8 3v4M16 3v4M4 10h16" /></>,
  share: <><path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" /></>,
  settings: <><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>
};

function Icon({ d }: { d: React.ReactNode }) {
  return <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">{d}</svg>;
}

export function Nav({ current }: { current: string }) {
  const cur = (n: string) => (current === n ? 'page' : undefined);
  return (
    <nav className="nav" aria-label="메인 메뉴">
      <a href="#/home" aria-current={cur('home')}><Icon d={I.home} />Home</a>
      <a href="#/history" aria-current={cur('history')}><Icon d={I.history} />History</a>
      <a href="#/record" aria-label="운동 기록하기" aria-current={cur('record')} style={{ minHeight: 48 }}>
        <span className="plus"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg></span>
      </a>
      <a href="#/share" aria-current={cur('share')}><Icon d={I.share} />Share</a>
      <a href="#/settings" aria-current={cur('settings')}><Icon d={I.settings} />Profile</a>
    </nav>
  );
}
