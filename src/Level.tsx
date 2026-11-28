import { useState } from 'react';
import type { SportXp } from './lib/level';

export function XpBar({ s, h = 6 }: { s: SportXp; h?: number }) {
  const pct = s.need ? (s.cur / s.need) * 100 : 100;
  return <span style={{ display: 'block', height: h, background: 'var(--line)', borderRadius: h / 2, overflow: 'hidden' }}><span style={{ display: 'block', height: '100%', width: pct + '%', background: 'var(--accent-line)' }} /></span>;
}

// 종목 페이지 맨 위 레벨 카드
export function LevelCard({ s }: { s: SportXp }) {
  const [open, setOpen] = useState(false);
  return (
    <button type="button" className="card col" style={{ gap: 8, textAlign: 'left', width: '100%', border: '1px solid var(--line2)' }} aria-expanded={open} onClick={() => setOpen(!open)}>
      <div className="between" style={{ alignItems: 'flex-end' }}>
        <span className="col" style={{ gap: 0 }}><span className="small muted">{s.ko} 레벨</span><span className="display" style={{ fontSize: 44, lineHeight: 1 }}>LV.{s.level}</span></span>
        <span className="small muted num">{s.need ? `${s.cur.toLocaleString('ko-KR')} / ${s.need.toLocaleString('ko-KR')} XP` : 'MAX'}</span>
      </div>
      <XpBar s={s} h={8} />
      <span className="small muted">{s.need ? `다음 레벨까지 ${(s.need - s.cur).toLocaleString('ko-KR')} XP · ` : ''}누적 {s.xp.toLocaleString('ko-KR')} XP {open ? '' : '· 자세히'}</span>
      {open && (
        <span className="col" style={{ gap: 4, paddingTop: 4 }}>
          {s.parts.map((p) => <span key={p.label} className="between small"><span className="muted">{p.label}</span><span className="num">+{p.xp.toLocaleString('ko-KR')}</span></span>)}
          <span className="small muted" style={{ fontSize: 11, lineHeight: 1.5, paddingTop: 4 }}>운동 기록 +10 · PR +20 · 주간 미션 +30 (3개 모두 +50 보너스) · 월간 미션 +100 · 시즌 미션 +300 · 수식어 브론즈 +20, 실버 +50, 골드 +100, 플래티넘 +200, 레전드 +500</span>
        </span>
      )}
    </button>
  );
}

// 레벨업 축하 화면
export function LevelUp({ items, onClose }: { items: { ko: string; level: number }[]; onClose: () => void }) {
  return (
    <div role="dialog" aria-modal="true" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.92)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 24 }}>
      <span className="display" style={{ fontSize: 22, color: 'var(--accent-text)', letterSpacing: 4 }}>LEVEL UP</span>
      {items.map((it) => (
        <span key={it.ko} className="col" style={{ alignItems: 'center', gap: 0 }}>
          <span className="small muted">{it.ko}</span>
          <span className="display" style={{ fontSize: 88, lineHeight: 1 }}>LV.{it.level}</span>
        </span>
      ))}
      <button type="button" className="btn btn-light" style={{ marginTop: 12, minWidth: 160 }} onClick={onClose}>좋아요</button>
    </div>
  );
}
