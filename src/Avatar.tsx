import type { Profile } from './lib/db';

/** 프로필 사진(없으면 이름 첫 글자) */
export function Avatar({ p, size = 52 }: { p: Profile; size?: number }) {
  const box: React.CSSProperties = { width: size, height: size, borderRadius: '50%', flexShrink: 0, overflow: 'hidden', background: '#222', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: Math.round(size * 0.38), fontWeight: 600 };
  return p.avatar
    ? <img src={p.avatar} alt="" style={{ ...box, objectFit: 'cover' }} />
    : <span style={box} aria-hidden="true">{p.name.slice(0, 1).toUpperCase()}</span>;
}

/** 고른 사진을 가운데 정사각형으로 잘라 작은 JPEG(data URL)로 만듦. 기기 안에만 저장돼요 */
export function makeAvatar(f: File, px = 320): Promise<string> {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(f);
    const im = new Image();
    im.onload = () => {
      const s = Math.min(im.naturalWidth, im.naturalHeight);
      const c = document.createElement('canvas');
      c.width = c.height = px;
      c.getContext('2d')!.drawImage(im, (im.naturalWidth - s) / 2, (im.naturalHeight - s) / 2, s, s, 0, 0, px, px);
      URL.revokeObjectURL(url);
      res(c.toDataURL('image/jpeg', 0.85));
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('사진을 열 수 없어요')); };
    im.src = url;
  });
}
