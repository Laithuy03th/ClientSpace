import { describe, it, expect, vi } from 'vitest';
import sharp from 'sharp';

// `fail` stands in for a host where the text cannot be drawn.
const h = vi.hoisted(() => ({ fail: false }));
vi.mock('next/og', async (orig) => {
  const real = await orig<typeof import('next/og')>();
  return { ImageResponse: function (...a: ConstructorParameters<typeof real.ImageResponse>) { if (h.fail) throw new Error('no font'); return new real.ImageResponse(...a); } };
});
import { watermark } from '@/modules/media/provider';

const plain = () => sharp({ create: { width: 800, height: 600, channels: 3, background: '#f5e6c8' } }).png().toBuffer();
const counted = () => { const c = { n: 0, src: async () => { c.n++; return new Response(new Uint8Array(await plain()), { headers: { 'Content-Type': 'image/png' } }); } }; return c; };
/** Share of pixels the mark changed. */
const marked = async (r: Response) => {
  const a = await sharp(await plain()).raw().toBuffer(), b = await sharp(Buffer.from(await r.arrayBuffer())).removeAlpha().raw().toBuffer();
  let n = 0; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 30) n++;
  return n / (a.length / 3);
};

describe('watermark on previews behind a payment gate', () => {
  it('marks the whole preview with the studio text, and renders it once per instance', async () => {
    const c = counted(), r = await watermark(c.src, 'Mộc Xanh · bản xem trước', 'a:1:preview');
    expect(r.headers.get('content-type')).toBe('image/webp');
    expect(await marked(r)).toBeGreaterThan(0.01);
    await watermark(c.src, 'Mộc Xanh · bản xem trước', 'a:1:preview');
    expect(c.n).toBe(1);
  });
  it('still marks the preview when text cannot be drawn, and does not keep that result', async () => {
    h.fail = true;
    try {
      const c = counted(), r = await watermark(c.src, 'Mộc Xanh · bản xem trước', 'a:2:preview');
      expect(await marked(r)).toBeGreaterThan(0.01);
      await watermark(c.src, 'Mộc Xanh · bản xem trước', 'a:2:preview');
      expect(c.n).toBe(2);
    } finally { h.fail = false; }
  });
});
