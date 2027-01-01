import { MARK, WORD, artWidth } from './lib/logo';

const INK = { red: 'var(--accent)', white: '#fff', grey: '#B4B8BB' };

/** ZONE5 로고. mark = Z5 마크, 아니면 ZONE 5 글자. h는 높이(px) */
export function Logo({ h, mark = false }: { h: number; mark?: boolean }) {
  const a = mark ? MARK : WORD;
  return (
    <svg role="img" aria-label="ZONE5" width={artWidth(a, h)} height={h} viewBox={a.box.join(' ')} style={{ display: 'block', flexShrink: 0 }}>
      {a.shapes.map(([c, d]) => <path key={d} fill={INK[c]} d={d} />)}
    </svg>
  );
}
