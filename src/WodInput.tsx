import { useMemo, useRef, useState } from 'react';
import { parseWod, type ParsedWod, type Picks } from './lib/wodparse';
import { searchMoves, type MoveDef } from './lib/movements';
import { fmtLabel } from './lib/util';

// 기록 화면 맨 위 한 칸 입력: 메모처럼 쓰거나 붙여넣거나 사진을 읽으면 아래 형식·동작·무게가 바로 채워진다.
// 못 읽은 줄은 숨기지 않고 보여 줘서 고르게 한다.
export interface WodText { text: string; picks: Picks }
export function WodInput({ gender, startOpen, initial, onText, onParsed }: { gender: 'm' | 'f'; startOpen: boolean; initial?: WodText; onText?: (t: WodText) => void; onParsed: (p: ParsedWod | null) => void }) {
  const [open, setOpen] = useState(startOpen || !!initial?.text);
  const [text, setText] = useState(initial?.text || '');
  const [picks, setPicks] = useState<Picks>(initial?.picks || {});
  const [caret, setCaret] = useState<number | null>(null); // 쓰는 중이면 커서 위치
  const [finding, setFinding] = useState(''); // 직접 고르는 중인 줄
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState<{ p: number; msg: string } | null>(null);
  const [err, setErr] = useState('');
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const blurT = useRef(0); // 추천 칩이 바로 사라지면 화면이 밀려 누르려던 곳이 어긋나서 잠깐 뒤에 지운다
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => (text.trim() ? parseWod(text, gender, picks) : null), [text, gender, picks]);

  const update = (t: string, pk: Picks = picks) => {
    setText(t); setPicks(pk); onText?.({ text: t, picks: pk });
    onParsed(t.trim() ? parseWod(t, gender, pk) : null);
  };
  const choose = (raw: string, v: string) => { setFinding(''); setQ(''); update(text, { ...picks, [raw]: v }); };

  const paste = async () => {
    setOpen(true); setErr('');
    try {
      const t = await navigator.clipboard.readText();
      if (t.trim()) { update(t, {}); return; }
      setErr('복사해 둔 글자가 없어요.');
    } catch { setErr('자동으로 못 붙여넣었어요. 위 칸을 길게 눌러 붙여넣어 주세요.'); }
    areaRef.current?.focus();
  };

  const photo = async (input: HTMLInputElement) => {
    const f = input.files?.[0];
    if (!f) return;
    setOpen(true); setErr('');
    setBusy({ p: 0, msg: '사진 준비 중' });
    try {
      const { readWodPhoto } = await import('./lib/ocr');
      const t = await readWodPhoto(f, (p, msg) => setBusy({ p, msg }));
      if (t.trim()) update(t, {}); // 못 읽으면 쓰던 글은 그대로 둔다
      else setErr('글자를 못 찾았어요. 정면에서 밝게 찍은 사진으로 다시 해 보세요.');
    } catch {
      setErr('사진을 읽지 못했어요. 인터넷이 연결돼 있는지 확인해 주세요 (처음 한 번은 글자 데이터를 받아야 해요).');
    } finally {
      setBusy(null);
      input.value = '';
    }
  };

  // 지금 쓰는 조각(줄이나 쉼표 사이)의 마지막 낱말로 동작 추천
  const before = caret === null ? '' : text.slice(0, caret);
  const piece = before.split(/[\n,]/).pop() || '';
  const word = piece.match(/(?:^|\s)([a-zㄱ-ㅎ가-힣][a-zㄱ-ㅎ가-힣\s&-]*)$/i)?.[1] || '';
  const found = word.trim() ? searchMoves(word, 4) : [];
  const same = (m: MoveDef) => [m.en, m.ko].some((n) => n.toLowerCase().replace(/[\s-]/g, '') === word.toLowerCase().replace(/[\s-]/g, ''));
  const sugg = found.length === 1 && same(found[0]) ? [] : found;
  const complete = (m: MoveDef) => {
    if (caret === null) return;
    const head = before.slice(0, before.length - word.length) + (m.en || m.ko) + ' ';
    update(head + text.slice(caret));
    setCaret(head.length);
    requestAnimationFrame(() => { areaRef.current?.focus(); areaRef.current?.setSelectionRange(head.length, head.length); });
  };

  const typing = caret !== null ? text.slice(before.length - piece.length).split(/[\n,]/)[0].trim() : '';
  const unread = (parsed ? [...parsed.unread, ...(parsed.strength?.unread || [])] : []).filter((u) => !typing || !u.raw.includes(typing));

  const line = parsed
    ? [fmtLabel(parsed.format), parsed.format === 'AMRAP' && parsed.capMin ? `${parsed.capMin}분` : '', parsed.format === 'EMOM' ? `${parsed.every || 1}분마다 ${parsed.sets}라운드` : '',
       parsed.format !== 'EMOM' && parsed.format !== 'Tabata' && parsed.sets > 1 ? `${parsed.sets}${parsed.format === '근력' ? '세트' : '라운드'}` : '', parsed.format === 'For Time' && parsed.capMin ? `캡 ${parsed.capMin}분` : ''].filter(Boolean).join(' · ')
    : '';
  const notes = parsed ? [...parsed.notes, ...(parsed.converted || parsed.strength?.converted ? ['kg는 lb로 바꿔서 넣었어요'] : [])] : [];

  const files = [camRef, galRef].map((r, k) => <input key={k} ref={r} type="file" accept="image/*" capture={k === 0 ? 'environment' : undefined} hidden aria-label={k === 0 ? '와드 사진 찍기' : '와드 사진 고르기'} onChange={(e) => photo(e.currentTarget)} />);

  if (!open) return <button type="button" className="btn" onClick={() => setOpen(true)}>Rewrite WOD</button>;

  return (
    <section className="col" style={{ gap: 10 }} id="wod-input">
      {busy ? (
        <div className="card col" style={{ gap: 8 }} role="status">
          <span className="small">{busy.msg} {Math.round(busy.p * 100)}%</span>
          <div style={{ height: 4, background: 'var(--line2)', borderRadius: 3, overflow: 'hidden' }}><div style={{ width: `${Math.round(busy.p * 100)}%`, height: '100%', background: 'var(--accent-line)', transition: 'width .2s' }} /></div>
        </div>
      ) : (
        <textarea ref={areaRef} value={text} rows={Math.min(12, Math.max(4, text.split('\n').length + 1))} aria-label="와드 쓰기" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          placeholder={'메모처럼 쓰거나 붙여넣으세요\n21-15-9 tc 12\nthruster 95\npull up'} style={{ fontSize: 16, lineHeight: 1.6 }}
          onChange={(e) => { update(e.target.value); setCaret(e.target.selectionStart); }}
          onSelect={(e) => setCaret(e.currentTarget.selectionStart)} onBlur={() => { blurT.current = window.setTimeout(() => setCaret(null), 200); }} onFocus={() => clearTimeout(blurT.current)} />
      )}
      {sugg.length > 0 && !busy && (
        <div className="chips" role="group" aria-label="동작 추천">
          {sugg.map((m) => <button key={m.key} type="button" className="chip" onMouseDown={(e) => e.preventDefault()} onClick={() => complete(m)}>{m.en || m.ko}</button>)}
        </div>
      )}
      <div className="grid3">
        <button type="button" className="btn" style={{ padding: 0 }} disabled={!!busy} onClick={paste} aria-label="와드 붙여넣기">PASTE</button>
        <button type="button" className="btn" style={{ padding: 0 }} disabled={!!busy} onClick={() => camRef.current?.click()} aria-label="화이트보드 사진 찍기">CAMERA</button>
        <button type="button" className="btn" style={{ padding: 0 }} disabled={!!busy} onClick={() => galRef.current?.click()} aria-label="갤러리에서 사진 고르기">GALLERY</button>
      </div>
      {files}
      {err && <span className="small" role="alert" style={{ color: 'var(--accent-text)' }}>{err}</span>}
      {unread.length > 0 && !busy && (
        <div className="col" id="wod-unread" style={{ gap: 14, border: '1px solid var(--accent-line)', borderRadius: 16, padding: 14 }}>
          <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 600 }}>못 읽은 줄 {unread.length}개</span>
          {unread.map((u) => (
            <div key={u.raw} className="col" style={{ gap: 8 }}>
              <span style={{ overflowWrap: 'anywhere' }}>{u.raw}</span>
              <div className="chips">
                {u.guess.map((m) => <button key={m.key} type="button" className="chip" onClick={() => choose(u.raw, m.key)}>{m.en || m.ko}</button>)}
                <button type="button" className="chip" aria-pressed={finding === u.raw} onClick={() => { setFinding(finding === u.raw ? '' : u.raw); setQ(''); }}>직접 고르기</button>
                <button type="button" className="chip" onClick={() => choose(u.raw, 'custom')}>그대로 넣기</button>
                <button type="button" className="chip" onClick={() => choose(u.raw, 'drop')}>빼기</button>
              </div>
              {finding === u.raw && <>
                <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="동작 검색 (예: ㅅ, 스, th)" aria-label="못 읽은 줄의 동작 검색" />
                {q.trim() && <div className="suggest">{searchMoves(q).map((m) => <button key={m.key} type="button" onClick={() => choose(u.raw, m.key)}><b>{m.en || m.ko}</b><span className="muted small">{m.ko}</span></button>)}</div>}
              </>}
            </div>
          ))}
        </div>
      )}
      {parsed && !busy && (parsed.moves.length > 0 || parsed.strength) && (
        <span className="small"><b>{line}</b><span className="muted"> · {gender === 'f' ? '여자' : '남자'} 무게 기준</span></span>
      )}
      {notes.map((n) => <span key={n} className="small muted">{n}.</span>)}
      {parsed && !busy && parsed.skipped.length > 0 && (
        <details className="small muted"><summary>와드가 아닌 것 같아 뺀 줄 {parsed.skipped.length}개</summary>{parsed.skipped.map((l) => <div key={l} style={{ marginTop: 4, overflowWrap: 'anywhere' }}>{l}</div>)}</details>
      )}
    </section>
  );
}

