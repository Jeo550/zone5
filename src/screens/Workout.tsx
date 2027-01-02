// 기록 요약 (2026-12-06 Jay 컨펌): 저장 직후와 일지·최근 기록에서 누르면 열리는 화면.
// 삼성헬스 운동 상세처럼 위에 오늘의 사진, 아래에 기록과 오늘 한 와드. 공유는 여기서 Share 버튼으로.
import { useRef, useState } from 'react';
import { AbilityUpCard } from '../AbilityUp';
import { db, type Workout as W } from '../lib/db';
import { useLive, useSession, go } from '../App';
import { Splits } from './Hyrox';
import { addPhotos, MAX_PHOTOS, savePhoto } from '../lib/photos';
import { compareText, displayResult, isBetter, labelDate, moveName, musclesOf, sameLevel, sameWod, wodName, tagLabel } from '../lib/util';
import { CARDIO } from '../lib/cardio';

const DOW = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

/** THE WOD 첫 줄: 3 ROUNDS FOR TIME · CAP 12 MIN 같은 형식 */
function formatLine(w: W): string {
  const sets = w.sets && w.sets > 1 ? w.sets : 0;
  let s: string;
  if (w.format === '근력') s = (w.rm ? `${w.rm}RM` : 'STRENGTH') + (sets ? ` · ${sets} SETS` : '');
  else if (w.format === 'For Time') s = (sets ? `${sets} ROUNDS ` : '') + 'FOR TIME' + (w.capMin ? ` · CAP ${w.capMin} MIN` : '');
  else if (w.format === 'AMRAP') s = `AMRAP${w.capMin ? ` ${w.capMin} MIN` : ''}` + (sets ? ` × ${sets}` : '');
  else if (w.format === 'EMOM') s = (w.every && w.every > 1 ? `E${w.every}MOM` : 'EMOM') + (sets ? ` ${sets * (w.every || 1)} MIN` : '');
  else if (w.format === CARDIO) s = 'CARDIO' + (sets ? ` · ${sets} SETS` : '') + (w.capMin ? ` · ${w.capMin} MIN` : '');
  else s = w.format.toUpperCase() + (sets ? ` · ${sets} ROUNDS` : '');
  return s + (w.team && w.team > 1 ? ' · TEAM OF 2' : '');
}

/** 21-15-9 → 45 같은 횟수 합 (못 읽으면 0) */
const repsOf = (amount: string) => { const ns = amount.split(/[-,/x×\s]+/).map((x) => Number(x)); return ns.every((n) => Number.isFinite(n) && n > 0) ? ns.reduce((a, b) => a + b, 0) : 0; };

function totals(w: W) {
  const mult = w.format === 'For Time' && w.sets && w.sets > 1 ? w.sets : 1;
  let reps = 0, lb = 0;
  for (const m of w.moves) {
    if (m.kind !== 'r' && m.kind !== 'w') continue;
    const r = repsOf(m.amount) * mult; reps += r;
    const kg = Number(m.kg); if (m.kind === 'w' && Number.isFinite(kg) && kg > 0) lb += r * kg;
  }
  return { reps, lb: Math.round(lb) };
}

export function Workout({ id, saved }: { id: number; saved?: boolean }) {
  const { profile, toast } = useSession();
  const all = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], null as W[] | null);
  const [idx, setIdx] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);

  if (!all) return <main className="screen" />;
  const w = all.find((x) => x.id === id);
  if (!w) return <main className="screen"><h1 className="h1">Workout</h1><div className="empty">기록을 찾을 수 없어요.<a href="#/history" className="btn" style={{ width: '100%' }}>History</a></div></main>;

  const photos = w.photos || [];
  const setPhotos = async (ps: string[]) => { await db.workouts.update(w.id!, { photos: ps.length ? ps : undefined }); };
  const onFiles = async (fs: FileList | null) => { if (!fs?.length) return; setBusy(true); try { await setPhotos(await addPhotos(photos, fs)); } finally { setBusy(false); } };

  const same = all.filter((x) => x.id !== w.id && sameWod(x, w) && (x.date < w.date || (x.date === w.date && x.createdAt < w.createdAt)) && x.result).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const prev = same.filter((x) => sameLevel(x, w)); // Rx는 Rx끼리, Scaled는 Scaled끼리 비교
  const nth = prev.length + 1;
  const cmp = prev[0] && w.result ? compareText(w.format, w.result, prev[0].result) : null;
  const res = displayResult(w.format, w.result) || '—';
  const eyebrow = [`${w.date.slice(5).replace('-', '.')} ${DOW[new Date(w.date + 'T00:00').getDay()]}`, w.sport === 'crossfit' ? 'CROSSFIT' : 'HYROX', w.format === '근력' ? 'STRENGTH' : w.format.toUpperCase(), w.sport === 'crossfit' && w.format !== CARDIO ? (w.rx ? 'RX' : 'SCALED') : ''].filter(Boolean).join(' · ');
  const resLabel = w.format === 'For Time' ? (w.capped ? 'REPS' : 'TIME') : w.format === '근력' ? 'WEIGHT' : w.format === 'AMRAP' || w.format === 'EMOM' ? 'ROUNDS' : 'RESULT';
  const { reps, lb } = totals(w);
  const muscles = musclesOf(w);
  const best = prev.length > 0 && !!w.result && prev.every((x) => !x.result || isBetter(w.format, w.result, x.result));

  const del = async () => {
    if (!confirm(`"${wodName(w)}" 기록을 지울까요? 사진도 같이 지워져요.`)) return;
    await db.workouts.delete(w.id!); toast('지웠어요'); go('history?d=' + w.date);
  };
  const onScroll = () => { const el = strip.current; if (el) setIdx(Math.round(el.scrollLeft / el.clientWidth)); };

  const head = (
    <div className="col" style={{ gap: 6 }}>
      <span className="eyebrow" style={{ color: photos.length ? 'var(--text2)' : 'var(--muted)' }}>{eyebrow}</span>
      <span style={{ fontSize: 34, fontWeight: 600, letterSpacing: '-0.03em', lineHeight: 1.1, wordBreak: 'break-word' }}>{wodName(w)}</span>
    </div>
  );

  return (
    <main className="screen" style={photos.length ? { paddingTop: 0 } : undefined}>
      {photos.length > 0 ? (
        <div style={{ position: 'relative', margin: '0 -22px' }}>
          <div ref={strip} onScroll={onScroll} style={{ display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', aspectRatio: '4 / 5', maxHeight: '68vh' }}>
            {photos.map((p, i) => (
              <button key={i} type="button" onClick={() => setViewer(i)} aria-label={`사진 ${i + 1} 크게 보기`} style={{ flex: '0 0 100%', scrollSnapAlign: 'start', padding: 0, border: 'none', background: '#000' }}>
                <img src={p} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
              </button>
            ))}
          </div>
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: 'linear-gradient(rgba(0,0,0,0.55), transparent 22%, transparent 50%, #000 100%)' }} />
          <div className="between" style={{ position: 'absolute', top: 'calc(env(safe-area-inset-top) + 14px)', left: 22, right: 22 }}>
            <a href={'#/history?d=' + w.date} className="small" style={{ textDecoration: 'none', fontWeight: 500 }}>‹ History</a>
            {photos.length > 1 && <span className="num small" style={{ background: 'rgba(0,0,0,0.55)', borderRadius: 999, padding: '3px 10px' }}>{idx + 1} / {photos.length}</span>}
          </div>
          <div style={{ position: 'absolute', left: 22, right: 22, bottom: 18, pointerEvents: 'none' }}>{head}</div>
        </div>
      ) : (
        <>
          <a href={'#/history?d=' + w.date} className="small muted" style={{ textDecoration: 'none' }}>‹ History</a>
          {head}
        </>
      )}

      {saved && <AbilityUpCard id={w.id!} />}

      <section className="col" style={{ gap: 6 }}>
        <div className="between" style={{ alignItems: 'flex-end' }}>
          <div className="col" style={{ gap: 4 }}><span className="eyebrow">{resLabel}</span><span className="big-num" style={{ fontSize: 64 }}>{res}</span></div>
          <div className="col" style={{ gap: 6, alignItems: 'flex-end', textAlign: 'right' }}>
            {(w.pr || best) && <span className="pr" style={{ fontSize: 11 }}>PR{cmp && cmp.good ? ' · ' + cmp.text.replace('지난번보다 ', '') : ''}</span>}
            {prev[0] ? <span className="small muted">지난번 {displayResult(prev[0].format, prev[0].result)} · {nth}번째</span> : nth === 1 && w.result ? <span className="small muted">{same.length ? `첫 ${w.rx ? 'Rx' : 'Scaled'} 기록` : '첫 기록'}</span> : null}
          </div>
        </div>
        {cmp && !cmp.good && <span className="small muted">{cmp.text}</span>}
        {w.best?.length ? <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}><span className="eyebrow" style={{ color: 'inherit' }}>New Best</span> · {w.best.map((b) => `${b.name} ${b.lb}lb`).join(', ')}</span> : null}
      </section>

      <section className="col" style={{ gap: 0 }}>
        <div className="between" style={{ borderBottom: '1px solid var(--line2)', paddingBottom: 10 }}><h2 className="h2">The WOD</h2><span className="small muted num" style={{ textAlign: 'right' }}>{formatLine(w)}</span></div>
        {w.moves.length === 0 ? <span className="small muted" style={{ padding: '12px 0' }}>동작 기록이 없어요.</span> : w.moves.map((m, i) => {
          const unit = m.kind === 'd' ? 'm' : m.kind === 'c' ? 'cal' : '';
          const amt = /^\d+$/.test(m.amount) ? m.amount + unit : m.amount;
          return (
            <div key={i} className="between" style={{ minHeight: 48, borderBottom: '1px solid var(--line)', alignItems: 'center' }}>
              <span style={{ fontSize: 15 }}>{moveName(m)}</span>
              <span className="num" style={{ fontSize: 15, textAlign: 'right' }}>{[m.kg ? m.kg + 'lb' : '', amt].filter(Boolean).join(' · ')}</span>
            </div>
          );
        })}
        {w.splits && w.splits.length > 0 && <div style={{ marginTop: 12 }}><Splits splits={w.splits} /></div>}
      </section>

      {(reps > 0 || w.durationMin || muscles.length > 0) && (
        <div className="grid3">
          <div className="stat"><span>Reps</span><span>{reps || '—'}</span></div>
          <div className="stat"><span>{lb ? 'Volume' : 'Time'}</span><span>{lb ? <>{lb.toLocaleString('en-US')}<small style={{ fontSize: 12 }}>lb</small></> : w.durationMin ? <>{w.durationMin}<small style={{ fontSize: 12 }}>분</small></> : '—'}</span></div>
          <div className="stat"><span>Muscles</span><span style={{ fontSize: 14, fontFamily: 'var(--sans)', fontWeight: 400, letterSpacing: 0, paddingTop: 8 }}>{muscles.slice(0, 3).join(' · ') || '—'}</span></div>
        </div>
      )}

      {/* HEART RATE (Health Connect) — 심박 연동 스레드에서 <HeartCard workout={w} /> 를 여기에 넣음 */}

      {(w.tags.length > 0 || w.good || w.bad || w.next) && (
        <section className="col" style={{ gap: 8 }}>
          <h2 className="h2">Notes</h2>
          {w.tags.length > 0 && <div className="chips">{w.tags.map((tg) => <span key={tg} className="tag">{tagLabel(tg)}</span>)}</div>}
          {w.good && <p className="small" style={{ margin: 0 }}><b>Went Well</b> <span className="muted">{w.good}</span></p>}
          {w.bad && <p className="small" style={{ margin: 0 }}><b>To Improve</b> <span className="muted">{w.bad}</span></p>}
          {w.next && <p className="small" style={{ margin: 0 }}><b style={{ color: 'var(--accent-text)' }}>Next Time</b> <span className="muted">{w.next}</span></p>}
        </section>
      )}

      {photos.length < MAX_PHOTOS && (
        <button type="button" className="card between" disabled={busy} onClick={() => fileRef.current?.click()} style={{ border: '1px dashed var(--line3)', textAlign: 'left', padding: '14px 18px' }}>
          <span className="col" style={{ gap: 2 }}><span className="eyebrow" style={{ color: 'var(--text2)' }}>{busy ? 'Loading' : 'Add Photo'}</span><span className="small muted">오늘의 사진을 기록에 남겨요 · {photos.length} / {MAX_PHOTOS}</span></span>
          <span className="muted">+</span>
        </button>
      )}
      <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void onFiles(e.target.files); e.target.value = ''; }} />

      <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} onClick={() => go('share?id=' + w.id)}>Share</button>
      <div className="grid2">
        <button type="button" className="btn" onClick={() => go('record?id=' + w.id)}>Edit</button>
        <button type="button" className="btn" onClick={() => go('record?again=' + w.id)}>Run It Back</button>
      </div>
      {saved ? <button type="button" className="btn btn-ghost" onClick={() => go('home')}>Done</button>
        : <button type="button" className="btn btn-ghost" style={{ color: 'var(--accent-text)' }} onClick={del}>Delete</button>}

      {viewer !== null && photos[viewer] && (
        <PhotoViewer photos={photos} start={viewer} name={`zone5-${w.date}`} onClose={() => setViewer(null)}
          onCover={async (i) => { await setPhotos([photos[i], ...photos.filter((_, j) => j !== i)]); setViewer(0); setIdx(0); strip.current?.scrollTo({ left: 0 }); toast('대표 사진으로 바꿨어요'); }}
          onDelete={async (i) => { if (!confirm('이 사진을 지울까요?')) return; const rest = photos.filter((_, j) => j !== i); await setPhotos(rest); setViewer(rest.length ? Math.min(i, rest.length - 1) : null); setIdx(0); strip.current?.scrollTo({ left: 0 }); toast('사진을 지웠어요'); }} />
      )}
    </main>
  );
}

/** 사진 크게 보기: 좌우로 넘기기, 대표 사진, 갤러리 저장, 지우기 */
function PhotoViewer({ photos, start, name, onClose, onCover, onDelete }: { photos: string[]; start: number; name: string; onClose: () => void; onCover: (i: number) => void; onDelete: (i: number) => void }) {
  const [i, setI] = useState(start);
  const ref = useRef<HTMLDivElement>(null);
  const init = (el: HTMLDivElement | null) => { if (el && !ref.current) { ref.current = el; requestAnimationFrame(() => el.scrollTo({ left: start * el.clientWidth })); } };
  return (
    <div role="dialog" aria-modal="true" aria-label="사진 보기" style={{ position: 'fixed', inset: 0, zIndex: 60, background: '#000', display: 'flex', flexDirection: 'column' }}>
      <div className="between" style={{ padding: 'calc(env(safe-area-inset-top) + 12px) 18px 8px' }}>
        <button type="button" className="btn btn-ghost" style={{ color: 'var(--text)', padding: '0 4px' }} onClick={onClose} aria-label="닫기">✕</button>
        <span className="num">{i + 1} / {photos.length}</span>
        <span style={{ width: 32 }} />
      </div>
      <div ref={init} onScroll={(e) => setI(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))} style={{ flex: 1, display: 'flex', overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none', touchAction: 'pan-x pinch-zoom' }}>
        {photos.map((p, k) => <div key={k} style={{ flex: '0 0 100%', scrollSnapAlign: 'start', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><img src={p} alt={`사진 ${k + 1}`} style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }} /></div>)}
      </div>
      <div className="grid3" style={{ padding: '14px 18px calc(env(safe-area-inset-bottom) + 18px)' }}>
        <button type="button" className="btn" disabled={i === 0} onClick={() => onCover(i)}>{i === 0 ? 'Cover' : '대표 사진'}</button>
        <button type="button" className="btn" onClick={() => void savePhoto(photos[i], `${name}-${i + 1}.jpg`)}>갤러리 저장</button>
        <button type="button" className="btn" style={{ color: 'var(--accent-text)' }} onClick={() => onDelete(i)}>Delete</button>
      </div>
    </div>
  );
}
