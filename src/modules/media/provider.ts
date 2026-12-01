import 'server-only';
import { createReadStream } from 'node:fs';
import { mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createHash } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';
import sharp from 'sharp';
import { env } from '@/lib/env';
import { AppError, fail } from '@/lib/errors';
import { hmac, safeEqual } from '@/lib/crypto';
import type { MediaAsset, MediaKind } from '@/lib/schema';

export type Rendition = 'thumb' | 'preview' | 'stream' | 'original';
export interface Inspected { bytes: number; format: string; mime: string; width?: number; height?: number; durationMs?: number; providerAssetId: string; version?: string; checksum?: string; audio?: boolean }
export interface UploadTarget { url: string; fields: Record<string, string>; chunkSize: number }
type Ref = Pick<MediaAsset, 'publicId' | 'kind' | 'format' | 'providerVersion' | 'deliveryType' | 'mime' | 'bytes'>;
export interface MediaProvider {
  id: 'cloudinary' | 'local' | 'bundled'; cloud: string;
  uploadTarget(publicId: string, kind: MediaKind, maxBytes: number, folder: string): UploadTarget;
  inspect(publicId: string, kind: MediaKind): Promise<Inspected | null>;
  /** Bytes fetched by our server. The provider URL never reaches the browser on this path. */
  stream(a: Ref, r: Rendition, range?: string | null): Promise<Response>;
  /** A URL that stops working at `expires`. null = this provider/rendition must be proxied. */
  expiringUrl(a: Ref, r: Rendition, expires: number, download?: string): string | null;
  destroy(publicId: string, kind: MediaKind): Promise<void>;
}
export const FORMATS: Record<MediaKind, string[]> = { image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif'], video: ['mp4', 'mov', 'webm'], raw: ['pdf', 'zip'] };
export const MIME: Record<string, string> = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', avif: 'image/avif', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', pdf: 'application/pdf', zip: 'application/zip' };
/** The only renditions that exist. Nothing is derived from query-string transformations. */
const WIDTH = { thumb: 480, preview: 2000 } as const;

// ── Range-aware file response ───────────────────────────────────────────────
export async function fileResponse(file: string, mime: string, range?: string | null): Promise<Response> {
  const st = await stat(file).catch(() => null);
  if (!st) fail('NOT_FOUND');
  const size = st!.size, base = { 'Content-Type': mime, 'Accept-Ranges': 'bytes' };
  const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range) : null;
  const body = (o?: { start: number; end: number }) => Readable.toWeb(createReadStream(file, o)) as unknown as ReadableStream;
  if (!m || (!m[1] && !m[2])) return new Response(body(), { headers: { ...base, 'Content-Length': String(size) } });
  const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])), end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
  if (start > end || start >= size) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + size } });
  return new Response(body({ start, end }), { status: 206, headers: { ...base, 'Content-Length': String(end - start + 1), 'Content-Range': 'bytes ' + start + '-' + end + '/' + size } });
}
async function resized(src: string, key: string, width: number) {
  const out = path.join(ROOT(), '_derived', createHash('sha1').update(key + ':' + width).digest('hex') + '.webp');
  if (!(await stat(out).catch(() => null))) {
    await mkdir(path.dirname(out), { recursive: true });
    const tmp = out + '.' + process.pid + Date.now();
    await sharp(src, { limitInputPixels: 80_000_000 }).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 84 }).toFile(tmp);
    await rename(tmp, out).catch(() => rm(tmp, { force: true }));
  }
  return out;
}

// ── Local (dev/test only; env.ts refuses it when APP_ENV=production) ────────
const ROOT = () => path.resolve(/*turbopackIgnore: true*/ process.env.LOCAL_MEDIA_DIR || '.data/media');
const safePath = (root: string, id: string) => { const p = path.resolve(/*turbopackIgnore: true*/ root, id); if (!p.startsWith(root + path.sep)) fail('NOT_FOUND'); return p; };
export const signLocal = (s: string) => hmac('local-media', s);
export const checkLocal = (s: string, sig: string) => safeEqual(signLocal(s), sig);
export const localPath = (publicId: string) => safePath(ROOT(), publicId);

/** Minimal container probing: enough to reject a renamed file and to read the real duration and frame size. */
export async function probe(file: string): Promise<{ format: string; width?: number; height?: number; durationMs?: number } | null> {
  const fh = await open(file, 'r');
  try {
    const { size } = await fh.stat(), head = Buffer.alloc(Math.min(64, size));
    await fh.read(head, 0, head.length, 0);
    if (head.subarray(4, 8).toString() === 'ftyp') {
      const brand = head.subarray(8, 12).toString();
      if (/avif|avis/.test(brand)) return { format: 'avif' };
      let pos = 0, dur: number | undefined, w: number | undefined, h: number | undefined;
      while (pos + 8 <= size) {
        const b = Buffer.alloc(16); await fh.read(b, 0, 16, pos);
        let len = b.readUInt32BE(0); if (len === 1) len = Number(b.readBigUInt64BE(8)); if (len === 0) len = size - pos;
        if (len < 8) break;
        if (b.subarray(4, 8).toString() === 'moov' && len < 64 * 1024 * 1024) {
          const moov = Buffer.alloc(len); await fh.read(moov, 0, len, pos);
          const mv = moov.indexOf('mvhd');
          if (mv > 0) { const v1 = moov[mv + 4] === 1, ts = moov.readUInt32BE(mv + (v1 ? 24 : 16)), d = v1 ? Number(moov.readBigUInt64BE(mv + 28)) : moov.readUInt32BE(mv + 20); if (ts) dur = Math.round((d / ts) * 1000); }
          for (let at = moov.indexOf('tkhd'); at > 0; at = moov.indexOf('tkhd', at + 4)) { const o = at + (moov[at + 4] === 1 ? 92 : 80); if (o + 8 > moov.length) break; const W = moov.readUInt32BE(o) >>> 16, H = moov.readUInt32BE(o + 4) >>> 16; if (W && H) { w = W; h = H; } }
          // Fragmented MP4 (e.g. from MediaRecorder) keeps the total in mehd or only in the fragments.
          const me = moov.indexOf('mehd');
          if (!dur && me > 0 && mv > 0) { const ts = moov.readUInt32BE(mv + 16); const d = moov[me + 4] === 1 ? Number(moov.readBigUInt64BE(me + 8)) : moov.readUInt32BE(me + 8); if (ts) dur = Math.round((d / ts) * 1000); }
        }
        pos += len;
      }
      return { format: brand.startsWith('qt') ? 'mov' : 'mp4', width: w, height: h, durationMs: dur || undefined };
    }
    if (head.readUInt32BE(0) === 0x1a45dfa3) {
      const b = Buffer.alloc(Math.min(size, 4096)); await fh.read(b, 0, b.length, 0);
      const d = b.indexOf(Buffer.from([0x44, 0x89])); let dur: number | undefined;
      if (d > 0) { const n = b[d + 2] & 0x7f; dur = n === 8 ? b.readDoubleBE(d + 3) : n === 4 ? b.readFloatBE(d + 3) : undefined; }
      const pick = (id: number) => { const at = b.indexOf(id, b.indexOf(0xe0)); if (at < 0) return undefined; const n = b[at + 1] & 0x7f; return n === 1 ? b[at + 2] : n === 2 ? b.readUInt16BE(at + 2) : undefined; };
      return { format: 'webm', durationMs: dur && Number.isFinite(dur) ? Math.round(dur) : undefined, width: pick(0xb0), height: pick(0xba) };
    }
    if (head.subarray(0, 5).toString() === '%PDF-') return { format: 'pdf' };
    if (head.readUInt32BE(0) === 0x504b0304) return { format: 'zip' };
    try { const m = await sharp(file).metadata(); if (m.format && m.width && m.height) { const r = (m.orientation ?? 1) >= 5; return { format: m.format === 'jpeg' ? 'jpg' : m.format === 'heif' ? 'avif' : m.format, width: r ? m.height : m.width, height: r ? m.width : m.height }; } } catch { /* not an image */ }
    return null;
  } finally { await fh.close(); }
}
export const local: MediaProvider = {
  id: 'local', cloud: 'local',
  uploadTarget(publicId, kind, maxBytes, folder) {
    const exp = Date.now() + 30 * 60_000, payload = [publicId, kind, maxBytes, exp].join('|');
    return { url: '/api/media/local/upload', chunkSize: 6 * 1024 * 1024, fields: { public_id: publicId, kind, max: String(maxBytes), exp: String(exp), folder, signature: signLocal('up|' + payload) } };
  },
  async inspect(publicId) {
    const f = localPath(publicId), st = await stat(f).catch(() => null);
    if (!st) return null;
    const p = await probe(f);
    if (!p) return { bytes: st.size, format: 'unknown', mime: 'application/octet-stream', providerAssetId: publicId };
    const checksum = createHash('sha256').update(await readFile(f)).digest('hex');
    return { bytes: st.size, format: p.format, mime: MIME[p.format] ?? 'application/octet-stream', width: p.width, height: p.height, durationMs: p.durationMs, providerAssetId: 'local:' + publicId, checksum };
  },
  async stream(a, r, range) {
    const f = localPath(a.publicId);
    if (a.kind === 'image' && (r === 'thumb' || r === 'preview')) return fileResponse(await resized(f, a.publicId, WIDTH[r]), 'image/webp');
    if (a.kind === 'video' && r === 'thumb') fail('NOT_FOUND');
    return fileResponse(f, a.mime, range);
  },
  expiringUrl(a, r, expires, download) {
    if (r === 'thumb' || r === 'preview') return null;
    const s = [a.publicId, expires, download ?? ''].join('|');
    return '/api/media/local/file?' + new URLSearchParams({ k: a.publicId, e: String(expires), n: download ?? '', s: signLocal('dl|' + s) });
  },
  async destroy(publicId) { await rm(localPath(publicId), { force: true }); },
};

// ── Bundled demo art shipped with the repo (synthetic, read-only) ───────────
const BUNDLE = () => path.join(process.cwd(), 'seed-assets');
export const bundled: MediaProvider = {
  id: 'bundled', cloud: 'bundled',
  uploadTarget: () => fail('FEATURE_UNAVAILABLE'),
  async inspect(publicId) { const f = safePath(BUNDLE(), publicId), st = await stat(f).catch(() => null), p = st && (await probe(f)); return p ? { bytes: st.size, format: p.format, mime: MIME[p.format], width: p.width, height: p.height, durationMs: p.durationMs, providerAssetId: 'bundled:' + publicId, checksum: createHash('sha256').update(await readFile(f)).digest('hex') } : null; },
  async stream(a, r, range) {
    const f = safePath(BUNDLE(), a.publicId);
    if (a.kind === 'video' && r === 'thumb') { const poster = f.replace(/\.\w+$/, '.poster.jpg'); return fileResponse(poster, 'image/jpeg'); }
    // Read-only hosts cannot cache derivatives, so resize in memory.
    if (a.kind === 'image' && (r === 'thumb' || r === 'preview')) { const buf = await sharp(f).resize({ width: WIDTH[r], withoutEnlargement: true }).webp({ quality: 84 }).toBuffer(); return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/webp', 'Content-Length': String(buf.length) } }); }
    return fileResponse(f, a.mime, range);
  },
  expiringUrl: () => null,
  async destroy() { /* shipped with the app */ },
};

// ── Cloudinary (authenticated delivery type: originals and derivatives both need a signature) ──
const AUDIO: Record<string, string> = { mka: 'webm', weba: 'webm', m4a: 'mp4' };
let configured = false;
function cld() {
  const e = env();
  if (!e.CLOUDINARY_CLOUD_NAME || !e.CLOUDINARY_API_KEY || !e.CLOUDINARY_API_SECRET) fail('PROVIDER_UNAVAILABLE', 'Kho media chưa được cấu hình nên chưa thể tải tệp lên.');
  if (!configured) { cloudinary.config({ cloud_name: e.CLOUDINARY_CLOUD_NAME, api_key: e.CLOUDINARY_API_KEY, api_secret: e.CLOUDINARY_API_SECRET, secure: true }); configured = true; }
  return cloudinary;
}
const derivedUrl = (a: Ref, r: Rendition) => {
  const c = cld(), o = { type: 'authenticated', sign_url: true, secure: true, version: a.providerVersion };
  if (a.kind === 'image') return c.url(a.publicId, { ...o, resource_type: 'image', format: 'webp', transformation: [{ width: WIDTH[r as 'thumb'], crop: 'limit', quality: 'auto:good' }] });
  if (r === 'thumb') return c.url(a.publicId, { ...o, resource_type: 'video', format: 'jpg', transformation: [{ width: WIDTH.thumb, crop: 'limit', start_offset: '0' }] });
  // 720p stream used while a payment gate is locked, so the master is not what gets played.
  return c.url(a.publicId, { ...o, resource_type: 'video', format: 'mp4', transformation: [{ width: 1280, height: 720, crop: 'limit', video_codec: 'h264', quality: 'auto' }] });
};
export const cloud: MediaProvider = {
  id: 'cloudinary', get cloud() { return env().CLOUDINARY_CLOUD_NAME ?? ''; },
  uploadTarget(publicId, kind, _max, folder) {
    const c = cld(), e = env();
    // publicId already starts with `folder`, which is what places it in fixed mode. In dynamic mode that path means nothing to the Media Library: asset_folder decides.
    const place: Record<string, string> = e.CLOUDINARY_FOLDER_MODE === 'dynamic' ? { asset_folder: folder } : {};
    const params: Record<string, string | number> = { timestamp: Math.floor(Date.now() / 1000), public_id: publicId, ...place, type: 'authenticated', overwrite: 'false', allowed_formats: FORMATS[kind].join(',') };
    const signature = c.utils.api_sign_request(params, e.CLOUDINARY_API_SECRET!);
    return { url: 'https://api.cloudinary.com/v1_1/' + e.CLOUDINARY_CLOUD_NAME + '/' + kind + '/upload', chunkSize: 6 * 1024 * 1024, fields: { ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])), api_key: e.CLOUDINARY_API_KEY!, signature } };
  },
  async inspect(publicId, kind) {
    try {
      const r: any = await cld().api.resource(publicId, { resource_type: kind, type: 'authenticated', media_metadata: true }); // without it the API omits duration and etag
      const raw = String(r.format ?? path.extname(publicId).slice(1)).toLowerCase();
      // Audio in a video container is reported by its audio name; the stored file keeps the container it was uploaded in.
      const audio = AUDIO[raw], format = audio ?? raw;
      return { bytes: r.bytes, format, mime: MIME[format] ?? 'application/octet-stream', width: r.width, height: r.height, durationMs: r.duration ? Math.round(r.duration * 1000) : undefined, audio: !!audio, providerAssetId: r.asset_id, version: String(r.version), checksum: r.etag };
    } catch (e: any) {
      if ((e?.error?.http_code ?? e?.http_code) === 404) return null;
      throw new AppError('PROVIDER_UNAVAILABLE');
    }
  },
  async stream(a, r, range) {
    const url = r === 'original' || (r === 'stream' && a.kind !== 'video') ? this.expiringUrl(a, 'original', Date.now() + 120_000)! : r === 'stream' ? derivedUrl(a, 'stream') : derivedUrl(a, r);
    const res = await fetch(url, { headers: range ? { Range: range } : {}, signal: AbortSignal.timeout(30_000), redirect: 'follow' }).catch(() => null);
    if (!res || (!res.ok && res.status !== 416)) throw new AppError(res?.status === 404 ? 'NOT_FOUND' : 'PROVIDER_UNAVAILABLE');
    const h = new Headers();
    for (const k of ['content-type', 'content-length', 'content-range', 'accept-ranges']) { const v = res.headers.get(k); if (v) h.set(k, v); }
    return new Response(res.body, { status: res.status, headers: h });
  },
  expiringUrl(a, r, expires, download) {
    if (r === 'thumb' || r === 'preview') return null; // signed delivery URLs do not expire, so previews are proxied
    return cld().utils.private_download_url(a.publicId, a.kind === 'raw' ? '' : a.format, { resource_type: a.kind, type: 'authenticated', expires_at: Math.floor(expires / 1000), attachment: !!download } as any);
  },
  async destroy(publicId, kind) {
    const r: any = await cld().uploader.destroy(publicId, { resource_type: kind, type: 'authenticated', invalidate: true });
    if (!['ok', 'not found'].includes(r?.result)) throw new AppError('PROVIDER_UNAVAILABLE');
  },
};
export const activeProvider = (): MediaProvider => (env().MEDIA_PROVIDER === 'local' ? local : cloud);
export const providerOf = (p: MediaAsset['provider']): MediaProvider => (p === 'local' ? local : p === 'bundled' ? bundled : cloud);

/** Applied server-side to what a client sees while payment is outstanding. */
export async function watermark(res: Response, text: string): Promise<Response> {
  const buf = Buffer.from(await res.arrayBuffer()), img = sharp(buf), m = await img.metadata();
  const w = m.width ?? 1200, h = m.height ?? 800, s = Math.max(18, Math.round(w / 34)), t = text.replace(/[<>&"']/g, ''), pw = Math.round(s * (t.length * 0.62 + 4));
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + w + '" height="' + h + '"><defs><pattern id="p" width="' + pw + '" height="' + s * 6 + '" patternUnits="userSpaceOnUse" patternTransform="rotate(-24)"><text x="0" y="' + s * 2 + '" font-family="Arial,sans-serif" font-size="' + s + '" font-weight="700" fill="#fff" fill-opacity=".34" stroke="#000" stroke-opacity=".22" stroke-width="1">' + t + '</text></pattern></defs><rect width="100%" height="100%" fill="url(#p)"/></svg>';
  const out = await img.composite([{ input: Buffer.from(svg) }]).webp({ quality: 80 }).toBuffer();
  return new Response(new Uint8Array(out), { headers: { 'Content-Type': 'image/webp', 'Content-Length': String(out.length) } });
}
/** Dev upload sink: same chunk protocol as Cloudinary (Content-Range + X-Unique-Upload-Id). */
export async function receiveLocal(o: { publicId: string; kind: string; max: number; exp: number; signature: string; file: Blob; range: string | null; uploadId: string | null }) {
  if (o.exp < Date.now() || !checkLocal('up|' + [o.publicId, o.kind, o.max, o.exp].join('|'), o.signature)) fail('FORBIDDEN');
  const f = localPath(o.publicId);
  if (await stat(f).catch(() => null)) fail('CONFLICT', 'Tệp đã tồn tại.');
  await mkdir(path.dirname(f), { recursive: true });
  const m = o.range ? /^bytes (\d+)-(\d+)\/(\d+)$/.exec(o.range) : null;
  if (!m) { if (o.file.size > o.max) fail('VALIDATION_ERROR', 'Tệp vượt giới hạn.'); await writeFile(f, Buffer.from(await o.file.arrayBuffer())); return { done: true }; }
  const start = Number(m[1]), end = Number(m[2]), total = Number(m[3]);
  if (total > o.max || !/^[\w-]{6,60}$/.test(o.uploadId ?? '')) fail('VALIDATION_ERROR', 'Tệp vượt giới hạn.');
  const part = f + '.' + o.uploadId + '.part';
  const fh = await open(part, start === 0 ? 'w' : 'r+');
  try { await fh.write(Buffer.from(await o.file.arrayBuffer()), 0, undefined, start); } finally { await fh.close(); }
  if (end + 1 < total) return { done: false };
  if ((await stat(part)).size !== total) fail('CONFLICT', 'Thiếu đoạn dữ liệu, hãy tải lại.');
  await rename(part, f);
  return { done: true };
}
