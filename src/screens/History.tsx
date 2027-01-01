import { useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession, go } from '../App';
import { wodName, setsLabel, displayResult, labelDate, parseYmd, today, ymd, fmtLabel } from '../lib/util';

export function History({ initial }: { initial?: string }) {
  const { profile } = useSession();
  const t = today();
  const [sel, setSel] = useState(initial || t);
  const [month, setMonth] = useState(() => { const d = parseYmd(initial || t); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);

  const days = new Set(ws.map((w) => w.date));
  const y = month.getFullYear(), m = month.getMonth();
  const first = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => ymd(new Date(y, m, i + 1)))];
  const monthCount = ws.filter((w) => w.date.startsWith(`${y}-${String(m + 1).padStart(2, '0')}`)).length;
  const list = ws.filter((w) => w.date === sel).sort((a, b) => a.createdAt - b.createdAt);
  const shift = (n: number) => setMonth(new Date(y, m + n, 1));

  return (
    <main className="screen">
      <h1 className="h1">History</h1>
      <div className="card col" style={{ gap: 12 }}>
        <div className="between">
          <button type="button" className="btn btn-ghost" style={{ minHeight: 40 }} onClick={() => shift(-1)} aria-label="이전 달">‹</button>
          <span className="num" style={{ fontSize: 17 }}>{y}. {m + 1} <span className="small muted" style={{ fontFamily: 'inherit', fontWeight: 400 }}>· {monthCount}회</span></span>
          <button type="button" className="btn btn-ghost" style={{ minHeight: 40 }} onClick={() => shift(1)} aria-label="다음 달">›</button>
        </div>
        <div className="cal" aria-hidden="true">{['일', '월', '화', '수', '목', '금', '토'].map((d) => <span key={d} className="small muted" style={{ textAlign: 'center' }}>{d}</span>)}</div>
        <div className="cal">
          {cells.map((c, i) => c === null ? <span key={i} /> : (
            <button key={c} type="button" aria-pressed={c === sel} aria-label={labelDate(c) + (days.has(c) ? ', 운동함' : '')}
              className={(days.has(c) ? 'done' : '') + (c > t ? ' future' : '')} onClick={() => setSel(c)}>
              {Number(c.slice(8))}
            </button>
          ))}
        </div>
      </div>

      <section className="col" style={{ gap: 10 }}>
        <div className="between"><h2 className="h2">{labelDate(sel)}</h2>{sel <= t && <a href={'#/record?d=' + sel} className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>+ Add Workout</a>}</div>
        {list.length === 0 ? <div className="empty">이날은 기록이 없어요.</div> : list.map((w) => (
          <button key={w.id} type="button" className="card" onClick={() => go('workout?id=' + w.id)} style={{ display: 'flex', gap: 14, alignItems: 'center', textAlign: 'left', padding: w.photos?.length ? 12 : 18 }}>
            {w.photos?.length ? (
              <span style={{ position: 'relative', width: 64, height: 64, flexShrink: 0 }}>
                <img src={w.photos[0]} alt="" style={{ width: 64, height: 64, borderRadius: 14, objectFit: 'cover', display: 'block' }} />
                {w.photos.length > 1 && <span className="num" style={{ position: 'absolute', right: 4, bottom: 4, fontSize: 10, background: 'rgba(0,0,0,0.7)', borderRadius: 999, padding: '1px 6px' }}>+{w.photos.length - 1}</span>}
              </span>
            ) : null}
            <span className="col" style={{ gap: 2, flex: 1, minWidth: 0 }}>
              <span className="small muted">{w.sport === 'crossfit' ? 'CrossFit' : 'HYROX'} · {fmtLabel(w.format)}{setsLabel(w)}{w.rx ? ' · Rx' : ' · Scaled'}{w.team && w.team > 1 ? ' · Team of 2' : ''}{w.capMin && w.format === 'For Time' ? ` · Cap ${w.capMin} min` : ''}{w.durationMin ? ` · ${w.durationMin} min` : ''}</span>
              <span style={{ fontWeight: 600, fontSize: 18, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{wodName(w)}</span>
              {w.best?.length ? <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span className="display" style={{ letterSpacing: 1 }}>NEW BEST</span> · {w.best.map((b) => `${b.name} ${b.lb}lb`).join(', ')}</span> : null}
            </span>
            <span className="col" style={{ gap: 4, alignItems: 'flex-end' }}>{w.pr && <span className="pr">PR</span>}<span className="num" style={{ fontSize: 22 }}>{displayResult(w.format, w.result) || '-'}</span></span>
            <span className="muted" aria-hidden="true">›</span>
          </button>
        ))}
      </section>
    </main>
  );
}
