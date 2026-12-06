// 기록에 붙이는 오늘의 사진 (2026-12-06 Jay 컨펌). 서버 없이 휴대폰 안(IndexedDB)에만 저장.
// 긴 변 1440px JPEG로 줄여서 한 장 약 0.2~0.4MB. 백업 파일·구글 드라이브 백업에도 같이 들어감.
export const MAX_PHOTOS = 3;

export async function compressPhoto(file: Blob, maxSide = 1440, quality = 0.82): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = url; });
    const s = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  } finally { URL.revokeObjectURL(url); }
}

/** 고른 파일들을 줄여서 기존 사진 뒤에 붙임 (최대 3장) */
export async function addPhotos(cur: string[], files: FileList | File[] | null): Promise<string[]> {
  const list = Array.from(files || []).filter((f) => f.type.startsWith('image/')).slice(0, Math.max(0, MAX_PHOTOS - cur.length));
  const out = [...cur];
  for (const f of list) { try { out.push(await compressPhoto(f)); } catch { /* 못 읽는 사진은 건너뜀 */ } }
  return out;
}

/** data URL 사진을 갤러리(다운로드)로 저장 */
export async function savePhoto(dataUrl: string, name: string) {
  const blob = await (await fetch(dataUrl)).blob();
  const file = new File([blob], name, { type: 'image/jpeg' });
  const isIOS = /iP(hone|ad|od)/.test(navigator.userAgent);
  if (isIOS && navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file] }); } catch { /* 취소 */ } return; }
  const u = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 60000);
}
