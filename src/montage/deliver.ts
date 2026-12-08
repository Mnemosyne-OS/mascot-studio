/**
 * Where a finished video goes. Today: a download, because the host's app-folder writer
 * accepts images, models and WAV only (no MP4/WebM yet). One seam, so the day the host
 * takes videos (or a bench takes them), only this file changes.
 */
export interface Delivered {
  kind: 'download';
  name: string;
}

export function exportFileName(title: string, mime: string, now = new Date()): string {
  const slug =
    title
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'montage';
  const stamp = now.toISOString().slice(0, 16).replace(/[-:T]/g, '');
  return `${slug}-${stamp}.${mime.startsWith('video/mp4') ? 'mp4' : 'webm'}`;
}

export async function deliverExport(blob: Blob, mime: string, title: string): Promise<Delivered> {
  const name = exportFileName(title, mime);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Chromium reads the blob after click() returns: revoke later
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { kind: 'download', name };
}
