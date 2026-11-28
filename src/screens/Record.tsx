import { useEffect, useRef, useState } from 'react';
import { db, type Move, type Sport, type Workout } from '../lib/db';
import { KIND, searchMoves, type MoveDef } from '../lib/movements';
import { useLive, useSession, go } from '../App';
import { displayResult, isBetter, labelDate, moveText, resultLabel, resultPlaceholder, sameWod, today, setsLabel } from '../lib/util';

const FORMATS = ['For Time', 'AMRAP', 'EMOM', '근력'];
const TAGS = ['컨디션 좋음', '컨디션 별로', '페이스 조절 성공', '초반 오버페이스', '그립 털림', '호흡 힘듦', '스케일함', '무릎·허리 불편'];

export function Record({ editId, date, sport: sportParam }: { editId?: number; date?: string; sport?: string }) {
  const { profile, toast } = useSession();
  const all = useLive(() => db.workouts.where('profileId').equals(profile.id!).toArray(), [profile.id], [] as Workout[]);
  const [loaded, setLoaded] = useState(!editId);
  const [sport, setSport] = useState<Sport>(sportParam === 'hyrox' ? 'hyrox' : 'crossfit');
  const [format, setFormat] = useState('For Time');
  const [sets, setSets] = useState(1);
  const [name, setName] = useState('');
  const [nameFocus, setNameFocus] = useState(false);
  const [moves, setMoves] = useState<Move[]>([]);
  const [q, setQ] = useState('');
  const [pending, setPending] = useState<MoveDef | null>(null);
  const [amount, setAmount] = useState('');
  const [kg, setKg] = useState('');
  const [result, setResult] = useState('');
  const [duration, setDuration] = useState('');
  const [rx, setRx] = useState(true);
  const [tags, setTags] = useState<string[]>([]);
  const [good, setGood] = useState('');
  const [bad, setBad] = useState('');
  const [next, setNext] = useState('');
  const [day, setDay] = useState(date || today());
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!editId) return;
    db.workouts.get(editId).then((w) => {
      if (!w) { setLoaded(true); return; }
      setSport(w.sport); setFormat(w.format); setSets(w.sets || 1); setName(w.name); setMoves(w.moves); setResult(w.result);
      setDuration(w.durationMin ? String(w.durationMin) : ''); setRx(w.rx); setTags(w.tags); setGood(w.good); setBad(w.bad); setNext(w.next); setDay(w.date);
      setLoaded(true);
    });
  }, [editId]);

  useEffect(() => { if (pending) amountRef.current?.focus(); }, [pending]);

  const sugg = searchMoves(q);
  const draft = { format, name, sets } as Workout;
  const history = name.trim() ? all.filter((w) => w.id !== editId && sameWod(w, draft)).sort((a, b) => b.date.localeCompare(a.date)) : [];
  const last = history[0];
  const best = history.reduce<Workout | undefined>((b, w) => (!b || isBetter(format, w.result, b.result) ? w : b), undefined);

  // 내가 만든 WOD 이름 목록 (불러오기용)
  const names = Array.from(new Map(all.filter((w) => w.name.trim()).sort((a, b) => a.date.localeCompare(b.date)).map((w) => [w.format + '|' + w.name.trim().toLowerCase(), w])).values());
  const nameSugg = nameFocus && name.trim() ? names.filter((w) => w.name.toLowerCase().includes(name.trim().toLowerCase()) && w.name !== name).slice(0, 4) : [];

  const pickWod = (w: Workout) => {
    setName(w.name); setFormat(w.format); setSets(w.sets || 1); setSport(w.sport); setRx(w.rx);
    if (!moves.length) setMoves(w.moves.map((m) => ({ ...m })));
    setNameFocus(false);
  };

  const pick = (m: MoveDef) => { setPending(m); setAmount(''); setKg(''); setQ(''); };
  const addMove = () => {
    if (!pending) return;
    setMoves([...moves, { key: pending.key, name: pending.ko, kind: pending.kind, amount: amount.trim(), kg: KIND[pending.kind].weight && kg.trim() ? kg.trim() : undefined }]);
    setPending(null);
  };
  const toggleTag = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);

  const save = async () => {
    if (saving) return;
    if (!name.trim() && !moves.length) { toast('WOD 이름이나 동작을 하나 이상 넣어 주세요'); return; }
    setSaving(true);
    const prev = all.filter((w) => w.id !== editId && sameWod(w, draft) && w.date <= day);
    const pr = prev.length > 0 && result.trim() !== '' && prev.every((w) => !w.result || isBetter(format, result, w.result));
    const w: Workout = {
      profileId: profile.id!, date: day, sport, format, sets: sport === 'crossfit' ? sets : undefined, name: name.trim() || format, result: result.trim(),
      durationMin: Number(duration) || undefined, rx, moves, tags, good: good.trim(), bad: bad.trim(), next: next.trim(), pr,
      createdAt: Date.now()
    };
    let id: number;
    if (editId) { const { createdAt: _c, ...rest } = w; void _c; await db.workouts.update(editId, rest); id = editId; }
    else id = (await db.workouts.add(w)) as number;
    toast(pr ? '새 PR이에요! 🔥' : '저장했어요');
    go('share?id=' + id);
  };

  if (!loaded) return <main className="screen" />;

  return (
    <main className="screen">
      <div className="between">
        <h1 className="h1">{editId ? '기록 고치기' : '운동 기록'}</h1>
        <label className="small muted" style={{ position: 'relative' }}>
          {labelDate(day)} ▾
          <input type="date" value={day} max={today()} onChange={(e) => e.target.value && setDay(e.target.value)} aria-label="날짜" style={{ position: 'absolute', inset: 0, opacity: 0, minHeight: 0 }} />
        </label>
      </div>

      <div className="seg" role="group" aria-label="종목">
        <button type="button" aria-pressed={sport === 'crossfit'} onClick={() => setSport('crossfit')}>CrossFit</button>
        <button type="button" aria-pressed={sport === 'hyrox'} onClick={() => setSport('hyrox')}>HYROX</button>
      </div>

      <div className="chips" role="group" aria-label="형식">
        {FORMATS.map((f) => <button key={f} type="button" className="chip" aria-pressed={format === f} onClick={() => setFormat(f)}>{f}</button>)}
      </div>

      {sport === 'crossfit' && (
        <div className="between card" style={{ padding: '8px 8px 8px 16px' }}>
          <span className="col" style={{ gap: 0 }}>
            <span style={{ fontWeight: 700 }}>{format === '근력' ? '세트 수' : '세트 (라운드) 수'}</span>
            <span className="small muted">{format === 'EMOM' ? '몇 분(라운드) 동안 했는지' : format === 'AMRAP' ? '같은 AMRAP을 몇 번 했는지' : format === '근력' ? '예: 5x5면 5' : '예: 5 Rounds For Time이면 5'}</span>
          </span>
          <span className="row" style={{ gap: 4 }}>
            <button type="button" className="btn" style={{ minHeight: 44, width: 44, padding: 0, fontSize: 20 }} aria-label="세트 줄이기" disabled={sets <= 1} onClick={() => setSets(Math.max(1, sets - 1))}>−</button>
            <input className="num" inputMode="numeric" aria-label="세트 수" value={sets} onChange={(e) => setSets(Math.max(1, Math.min(99, Number(e.target.value.replace(/\D/g, '')) || 1)))} style={{ width: 56, minHeight: 44, textAlign: 'center', fontSize: 20, padding: 0 }} />
            <button type="button" className="btn" style={{ minHeight: 44, width: 44, padding: 0, fontSize: 20 }} aria-label="세트 늘리기" onClick={() => setSets(Math.min(99, sets + 1))}>+</button>
          </span>
        </div>
      )}

      <div className="col" style={{ gap: 6 }}>
        <label className="label">WOD 이름<input value={name} onChange={(e) => setName(e.target.value)} onFocus={() => setNameFocus(true)} onBlur={() => setTimeout(() => setNameFocus(false), 150)} placeholder={sport === 'hyrox' ? '예: 하이록스 시뮬레이션' : '예: Fran, 오늘의 와드'} style={{ fontWeight: 700 }} /></label>
        {nameSugg.length > 0 && (
          <div className="suggest">
            {nameSugg.map((w) => <button key={w.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => pickWod(w)}><span style={{ fontWeight: 700 }}>{w.name}</span><span className="tag">내 WOD · {w.format}{setsLabel(w)}</span></button>)}
          </div>
        )}
        {last && (
          <div className="card-accent col" style={{ gap: 4 }}>
            <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>지난번 {last.name} · {labelDate(last.date)}</span>
            <span className="small">기록 {displayResult(last.format, last.result) || '-'}{best && best.result ? ` · 최고 ${displayResult(best.format, best.result)}` : ''}</span>
            {last.next && <span className="small muted">다음엔: {last.next}</span>}
            {!last.next && last.bad && <span className="small muted">아쉬운 점: {last.bad}</span>}
          </div>
        )}
      </div>

      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">동작</h2>
        {moves.map((m, i) => (
          <div key={i} className="list-row">
            <span className="num muted" style={{ width: 20 }}>{i + 1}</span>
            <span style={{ flex: 1 }}>{moveText(m)}</span>
            <button type="button" className="btn-ghost btn" style={{ minHeight: 40, padding: '0 8px' }} aria-label={m.name + ' 빼기'} onClick={() => setMoves(moves.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        {pending ? (
          <div className="card col" style={{ gap: 10, border: '1px solid var(--accent-border)' }}>
            <div className="between"><span style={{ fontWeight: 700 }}>{pending.ko} <span className="muted small">{pending.en}</span></span><button type="button" className="btn-ghost btn" style={{ minHeight: 32 }} onClick={() => setPending(null)}>취소</button></div>
            <span className="small muted">{KIND[pending.kind].hint}</span>
            <div className={KIND[pending.kind].weight ? 'grid2' : ''}>
              <label className="label">{KIND[pending.kind].amountLabel}<input ref={amountRef} className="num" inputMode="text" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={KIND[pending.kind].ph} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMove(); } }} /></label>
              {KIND[pending.kind].weight && <label className="label">무게 lb<input className="num" inputMode="decimal" value={kg} onChange={(e) => setKg(e.target.value)} placeholder="예: 95" onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMove(); } }} /></label>}
            </div>
            <button type="button" className="btn btn-light" onClick={addMove}>추가</button>
          </div>
        ) : (
          <div className="col" style={{ gap: 6 }}>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="동작 검색: 한 글자만 쳐도 돼요 (예: ㅅ, 스, th)" aria-label="동작 검색" />
            {sugg.length > 0 && (
              <div className="suggest">
                {sugg.map((m) => <button key={m.key} type="button" onClick={() => pick(m)}><span><b>{m.ko}</b> <span className="muted small">{m.en}</span></span><span className="tag">{KIND[m.kind].label}</span></button>)}
              </div>
            )}
            {q.trim() && sugg.length === 0 && (
              <button type="button" className="btn" onClick={() => pick({ key: 'custom-' + q.trim(), en: '', ko: q.trim(), kind: 'r', muscles: [] })}>“{q.trim()}” 직접 추가</button>
            )}
          </div>
        )}
      </section>

      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">기록</h2>
        <div className="grid2">
          <label className="label">{resultLabel(format)}<input className="num" value={result} onChange={(e) => setResult(e.target.value)} placeholder={resultPlaceholder(format)} style={{ fontSize: 20 }} /></label>
          <label className="label">운동 시간 (분)<input className="num" inputMode="numeric" value={duration} onChange={(e) => setDuration(e.target.value.replace(/[^\d]/g, ''))} placeholder="예: 60" /></label>
        </div>
        <button type="button" className="toggle-row" aria-pressed={rx} onClick={() => setRx(!rx)}>
          <span style={{ fontWeight: 700 }}>RX (정량대로 함)</span>
          <span className={'box' + (rx ? ' on' : '')} aria-hidden="true">{rx && '✓'}</span>
        </button>
      </section>

      <section className="col" style={{ gap: 8 }}>
        <h2 className="h2">오늘의 피드백</h2>
        <div className="chips">{TAGS.map((t) => <button key={t} type="button" className="chip" aria-pressed={tags.includes(t)} onClick={() => toggleTag(t)}>{t}</button>)}</div>
        <label className="label">잘한 점<textarea value={good} onChange={(e) => setGood(e.target.value)} placeholder="예: 스러스터 언브로큰 유지" /></label>
        <label className="label">아쉬운 점<textarea value={bad} onChange={(e) => setBad(e.target.value)} placeholder="예: 풀업 2라운드에서 끊김" /></label>
        <label className="label">다음엔<textarea value={next} onChange={(e) => setNext(e.target.value)} placeholder="같은 WOD를 다시 하면 여기 적은 게 먼저 보여요" /></label>
      </section>

      <button type="button" className="btn btn-primary" style={{ minHeight: 56, fontSize: 16 }} disabled={saving} onClick={save}>저장하고 공유 카드 만들기</button>
    </main>
  );
}
