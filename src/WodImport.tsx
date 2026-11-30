import { useMemo, useRef, useState } from 'react';
import { parseWod, type ParsedWod } from './lib/wodparse';
import { moveText } from './lib/util';

// 기록 화면 위쪽: 와드 글자를 붙여넣거나 화이트보드 사진을 찍으면 형식, 동작, 무게를 채운다
export function WodImport({ gender, onApply }: { gender: 'm' | 'f'; onApply: (p: ParsedWod) => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<{ p: number; msg: string } | null>(null);
  const [err, setErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const parsed = useMemo(() => (text.trim() ? parseWod(text, gender) : null), [text, gender]);

  const paste = async () => {
    setOpen(true);
    try { const t = await navigator.clipboard.readText(); if (t.trim()) setText(t); } catch { /* 권한 없음: 직접 붙여넣기 */ }
  };

  const photo = async (f?: File) => {
    if (!f) return;
    setOpen(true); setErr('');
    setBusy({ p: 0, msg: '사진 준비 중' });
    try {
      const { readWodPhoto } = await import('./lib/ocr');
      const t = await readWodPhoto(f, (p, msg) => setBusy({ p, msg }));
      if (!t.trim()) setErr('글자를 못 찾았어요. 화이트보드를 정면에서 밝게 다시 찍어 보세요.');
      setText(t);
    } catch {
      setErr('사진을 읽지 못했어요. 인터넷이 연결돼 있는지 확인해 주세요 (처음 한 번은 글자 데이터를 받아야 해요).');
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const apply = () => {
    if (!parsed) return;
    onApply(parsed);
    setOpen(false); setText('');
  };

  const fileInput = <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => photo(e.target.files?.[0])} />;

  if (!open) {
    return (
      <div className="grid2">
        <button type="button" className="btn display" style={{ fontSize: 18, letterSpacing: 1 }} onClick={paste} aria-label="와드 붙여넣기">PASTE WOD</button>
        <button type="button" className="btn display" style={{ fontSize: 18, letterSpacing: 1 }} onClick={() => fileRef.current?.click()} aria-label="화이트보드 사진">SCAN BOARD</button>
        {fileInput}
      </div>
    );
  }

  const fmtLine = parsed
    ? [parsed.format, parsed.format === 'AMRAP' && parsed.capMin ? `${parsed.capMin}분` : '', parsed.format === 'EMOM' ? `${parsed.every || 1}분마다 ${parsed.sets}라운드` : '',
       parsed.format !== 'EMOM' && parsed.format !== 'Tabata' && parsed.sets > 1 ? `${parsed.sets}라운드` : '', parsed.format === 'For Time' && parsed.capMin ? `캡 ${parsed.capMin}분` : ''].filter(Boolean).join(' · ')
    : '';

  return (
    <div className="card col" style={{ gap: 10, border: '1px solid var(--accent-border)' }}>
      <div className="between">
        <span className="display" style={{ fontSize: 20, letterSpacing: 1 }}>IMPORT WOD</span>
        <button type="button" className="btn-ghost btn" style={{ minHeight: 32 }} onClick={() => { setOpen(false); setText(''); setErr(''); }}>Close</button>
      </div>
      <span className="small muted">카톡, 인스타, 박스 공지에서 복사한 와드를 붙여넣거나 화이트보드 사진을 찍어요. 읽은 글자는 여기서 고칠 수 있어요.</span>
      {busy ? (
        <div className="col" style={{ gap: 6 }}>
          <span className="small">{busy.msg} {Math.round(busy.p * 100)}%</span>
          <div style={{ height: 6, background: 'var(--line, #333)', borderRadius: 3, overflow: 'hidden' }}><div style={{ width: `${Math.round(busy.p * 100)}%`, height: '100%', background: 'var(--accent, #7A1F2B)', transition: 'width .2s' }} /></div>
        </div>
      ) : (
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={7} aria-label="와드 글자"
          placeholder={'예:\nFor Time (TC 12)\n21-15-9\nThruster 95/65\nC2B Pull-up'} style={{ fontFamily: 'inherit', fontSize: 15 }} />
      )}
      {err && <span className="small" style={{ color: 'var(--accent-text)' }}>{err}</span>}
      {!busy && (
        <div className="grid2">
          <button type="button" className="btn display" style={{ fontSize: 18, letterSpacing: 1 }} onClick={paste} aria-label="다시 붙여넣기">RE-PASTE</button>
          <button type="button" className="btn display" style={{ fontSize: 18, letterSpacing: 1 }} onClick={() => fileRef.current?.click()} aria-label="사진 찍기">RESCAN</button>
        </div>
      )}
      {fileInput}
      {parsed && !busy && (
        <div className="col" style={{ gap: 4 }}>
          <span className="small" style={{ color: 'var(--accent-text)', fontWeight: 700 }}>READ AS</span>
          <span className="small"><b>{parsed.name || '이름 없음'}</b> · {fmtLine}</span>
          {parsed.moves.length ? parsed.moves.map((m, i) => (
            <span key={i} className="small">{i + 1}. {moveText(m)}{m.key.startsWith('custom-') ? ' (직접 추가)' : ''}</span>
          )) : <span className="small muted">동작을 못 찾았어요. 한 줄에 동작 하나씩 적어 주세요.</span>}
          {parsed.converted && <span className="small muted">kg는 lb로 바꿔서 넣었어요.</span>}
          {parsed.notes.map((n) => <span key={n} className="small muted">{n}.</span>)}
          <span className="small muted">{gender === 'f' ? '여자' : '남자'} 무게 기준이에요. 결과, 메모는 직접 넣어요.</span>
        </div>
      )}
      {!busy && <button type="button" className="btn btn-light display" style={{ fontSize: 18, letterSpacing: 1 }} disabled={!parsed || (!parsed.moves.length && !parsed.name)} onClick={apply}>LOAD WOD</button>}
    </div>
  );
}
