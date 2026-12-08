/**
 * Deck photos are kept in localStorage with the cast: a stage snapshot is shrunk to a small
 * square WebP first, so a deck of fifty creatures stays well under the storage quota.
 */
export function shrinkImage(dataUrl: string, size = 256): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('NO_2D_CONTEXT'));
        return;
      }
      const k = Math.min(size / img.width, size / img.height);
      const w = img.width * k;
      const h = img.height * k;
      ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
      const webp = canvas.toDataURL('image/webp', 0.86);
      resolve(webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png'));
    };
    img.onerror = () => reject(new Error('IMAGE_UNREADABLE'));
    img.src = dataUrl;
  });
}
