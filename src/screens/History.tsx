import { useState } from 'react';
import { db, type Workout } from '../lib/db';
import { useLive, useSession, go } from '../App';
import { Splits } from './Hyrox';
import { wodName, setsLabel, displayResult, labelDate, moveText, parseYmd, today, ymd } from '../lib/util';

export function History({ initial }: { initial?: string }) {
  const { profile, toast } = useSession();
  const t = today();
  const [sel, setSel] = useState(initial || t);
  const [month, setMonth] = useState(() => { const d = parseYmd(initial || t); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [open, setOpen] = useState<number | null>(null);
  const ws = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);

  const days = new Set(ws.map((w) => w.date));
  const y = month.getFullYear(), m = month.getMonth();
  const first = new Date(y, m, 1).getDay();
  const count = new Date(y, m + 1, 0).getDate();
  const cells: (string | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => ymd(new Date(y, m, i + 1)))];
  const monthCount = ws.filter((w) => w.date.startsWith(`${y}-${String(m + 1).padStart(2, '0')}`)).length;
  const list = ws.filter((w) => w.date === sel).sort((a, b) => a.createdAt - b.createdAt);
  const shift = (n: number) => setMonth(new Date(y, m + n, 1));

  const del = async (w: Workout) => {
    if (!confirm(`"${w.name}" 기록을 지울까요?`)) return;
    await db.workouts.delete(w.id!);
    toast('지웠어요');
  };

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
              className={(days.has(c) ? 'done' : '') + (c > t ? ' future' : '')} onClick={() => { setSel(c); setOpen(null); }}>
              {Number(c.slice(8))}
            </button>
          ))}
        </div>
      </div>

      <section className="col" style={{ gap: 10 }}>
        <div className="between"><h2 className="h2">{labelDate(sel)}</h2>{sel <= t && <a href={'#/record?d=' + sel} className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>+ 이날 기록 추가</a>}</div>
        {list.length === 0 ? <div className="empty">이날은 기록이 없어요.</div> : list.map((w) => (
          <div key={w.id} className="card col" style={{ gap: 10 }}>
            <button type="button" onClick={() => setOpen(open === w.id ? null : w.id!)} style={{ background: 'transparent', border: 'none', padding: 0, textAlign: 'left' }} aria-expanded={open === w.id}>
              <div className="between">
                <span className="col" style={{ gap: 2 }}>
                  <span className="small muted">{w.sport === 'crossfit' ? 'CrossFit' : 'HYROX'} · {w.format}{setsLabel(w)}{w.rx ? ' · Rx' : ' · 스케일'}{w.team && w.team > 1 ? ' · 2인 팀' : ''}{w.capMin && w.format === 'For Time' ? ` · 캡 ${w.capMin}분` : ''}{w.durationMin ? ` · ${w.durationMin}분` : ''}</span>
                  <span style={{ fontWeight: 900, fontSize: 18 }}>{wodName(w)}</span>
                  {w.best?.length ? <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 800, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}><span className="display" style={{ letterSpacing: 1 }}>NEW BEST</span> · {w.best.map((b) => `${b.name} ${b.lb}lb`).join(', ')}</span> : null}
                </span>
                <span className="row">{w.pr && <span className="pr">PR</span>}<span className="num" style={{ fontSize: 22 }}>{displayResult(w.format, w.result) || '-'}</span></span>
              </div>
            </button>
            {open === w.id && (
              <div className="col" style={{ gap: 8 }}>
                {w.splits && w.splits.length > 0 && <Splits splits={w.splits} />}
                {w.moves.length > 0 && <div className="col" style={{ gap: 2 }}>{w.moves.map((mv, i) => <span key={i} className="small" style={{ color: 'var(--text2)' }}>{moveText(mv)}</span>)}</div>}
                {w.tags.length > 0 && <div className="chips">{w.tags.map((tg) => <span key={tg} className="tag">{tg}</span>)}</div>}
                {w.good && <p className="small" style={{ margin: 0 }}><b>잘한 점</b> <span className="muted">{w.good}</span></p>}
                {w.bad && <p className="small" style={{ margin: 0 }}><b>아쉬운 점</b> <span className="muted">{w.bad}</span></p>}
                {w.next && <p className="small" style={{ margin: 0 }}><b style={{ color: 'var(--accent-text)' }}>다음엔</b> <span className="muted">{w.next}</span></p>}
                <button type="button" className="btn btn-light" onClick={() => go('record?again=' + w.id)}>이 WOD 다시 하기</button>
                <div className="grid3">
                  <button type="button" className="btn" onClick={() => go('share?id=' + w.id)}>공유</button>
                  <button type="button" className="btn" onClick={() => go('record?id=' + w.id)}>Edit</button>
                  <button type="button" className="btn" style={{ color: 'var(--accent-text)' }} onClick={() => del(w)}>Delete</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </section>
    </main>
  );
}
