// Media spike (master prompt §11.2). Uses a REAL Cloudinary account with two small synthetic files, then deletes them.
// npm run spike:cloudinary                      run the privacy/expiry/range checks
// npm run spike:cloudinary -- --manifest <dir>  compare a backup's media manifest with what the account really holds
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { readFile } from 'node:fs/promises';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../src/lib/env';
import { cloud } from '../src/modules/media/provider';

const e = env();
if (!e.CLOUDINARY_CLOUD_NAME || !e.CLOUDINARY_API_KEY || !e.CLOUDINARY_API_SECRET) { console.error('NOT RUN: CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are not set.'); process.exit(2); }
let bad = 0;
const say = (ok: boolean, name: string, detail = '') => { if (!ok) bad++; console.log((ok ? 'PASS ' : 'FAIL ') + name + (detail ? '  (' + detail + ')' : '')); };
const status = async (url: string, headers: Record<string, string> = {}) => { const r = await fetch(url, { headers, redirect: 'follow' }); await r.body?.cancel(); return { s: r.status, h: r.headers }; };

const mi = process.argv.indexOf('--manifest');
if (mi > 0) {
  const raw = await readFile(path.join(process.argv[mi + 1], 'media-manifest.ndjson.gz'));
  const rows = gunzipSync(raw).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).filter((x) => x.provider === 'cloudinary' && x.status === 'ready');
  for (const x of rows) { const got = await cloud.inspect(x.publicId, x.kind); if (!got) say(false, 'missing at provider', x._id); else if (got.bytes !== Number(x.bytes)) say(false, 'size differs', x._id); }
  console.log(rows.length + ' manifest entries checked');
  process.exit(bad ? 1 : 0);
}

// The folder only works if the configured mode is the account's real one, and the two modes fail silently when confused.
const cfg: any = await cloud.uploadTarget('x', 'image', 1, 'x') && await cloudinary.api.config({ settings: true }).catch((x: any) => ({ error: x?.error?.message ?? x?.message ?? 'unknown' }));
const mode = cfg?.settings?.folder_mode;
if (cfg.error) { console.error('FAIL cannot sign in to the account: ' + cfg.error); process.exit(1); }
say(mode === e.CLOUDINARY_FOLDER_MODE, 'CLOUDINARY_FOLDER_MODE matches the account', 'account=' + mode + ' configured=' + e.CLOUDINARY_FOLDER_MODE);
const folder = e.CLOUDINARY_FOLDER + '/_spike', id = folder + '/' + Date.now(), files = [{ kind: 'image' as const, file: 'seed-assets/', publicId: id + '-img' }, { kind: 'video' as const, file: 'seed-assets/', publicId: id + '-vid' }];
const { readdirSync } = await import('node:fs');
const all = readdirSync('seed-assets');
files[0].file += all.find((f) => /\.(png|jpg|webp)$/.test(f) && !f.includes('poster.jpg'))!; files[1].file += all.find((f) => f.endsWith('.mp4'))!;
try {
  for (const f of files) {
    // Same signed params the app issues, posted the way the browser posts them.
    const t = cloud.uploadTarget(f.publicId, f.kind, 50 * 1024 * 1024, folder), body = new FormData(), bytes = await readFile(f.file);
    for (const [k, v] of Object.entries(t.fields)) body.append(k, v);
    body.append('file', new Blob([new Uint8Array(bytes)]), path.basename(f.file));
    const up = await fetch(t.url, { method: 'POST', body }), j: any = await up.json();
    say(up.ok, f.kind + ': signed direct upload', up.ok ? j.bytes + ' bytes' : String(j?.error?.message ?? up.status));
    if (!up.ok) continue;
    say(j.type === 'authenticated', f.kind + ': delivery type is authenticated', j.type);
    const again = new FormData(); for (const [k, v] of Object.entries({ ...t.fields, public_id: f.publicId + '-other' })) again.append(k, v); again.append('file', new Blob([new Uint8Array(bytes)]), 'x');
    say(!(await fetch(t.url, { method: 'POST', body: again })).ok, f.kind + ': changing public_id breaks the upload signature');
    const meta = await cloud.inspect(f.publicId, f.kind);
    say(!!meta && meta.bytes === bytes.length, f.kind + ': admin API reports the real size', meta ? meta.format + ' ' + meta.width + 'x' + meta.height + (meta.durationMs ? ' ' + meta.durationMs + 'ms' : '') : 'none');
    say(!!meta?.checksum && (f.kind !== 'video' || !!meta.durationMs), f.kind + ': checksum' + (f.kind === 'video' ? ' and duration' : '') + ' come from the provider');
    const where: any = await cloudinary.api.resource(f.publicId, { resource_type: f.kind, type: 'authenticated' });
    const at = mode === 'dynamic' ? where.asset_folder : where.folder ?? path.posix.dirname(where.public_id);
    say(at === folder, f.kind + ': stored in the configured folder', String(at));
    const ref = { publicId: f.publicId, kind: f.kind, format: meta!.format, providerVersion: meta!.version, deliveryType: 'authenticated' as const, mime: meta!.mime, bytes: meta!.bytes };
    const plain = cloudinary.url(f.publicId, { resource_type: f.kind, type: 'authenticated', secure: true, format: meta!.format, version: meta!.version }), thumb = cloudinary.url(f.publicId, { resource_type: f.kind, type: 'authenticated', secure: true, format: f.kind === 'video' ? 'jpg' : 'webp', version: meta!.version, transformation: [{ width: 480, crop: 'limit' }] });
    const asUpload = plain.replace('/authenticated/', '/upload/');
    say((await status(plain)).s >= 400, f.kind + ': original without a signature is refused'); say((await status(thumb)).s >= 400, f.kind + ': thumbnail without a signature is refused'); say((await status(asUpload)).s >= 400, f.kind + ': original is not reachable as a public upload');
    const th = await cloud.stream(ref, 'thumb').catch((x) => x as Error); say(th instanceof Response && th.ok, f.kind + ': server can fetch the signed thumbnail', th instanceof Response ? th.headers.get('content-type') ?? '' : String(th));
    if (f.kind === 'video') { const sv = await cloud.stream(ref, 'stream', 'bytes=0-99').catch((x) => x as Error); say(sv instanceof Response && sv.ok, 'video: server can fetch the signed 720p stream', sv instanceof Response ? sv.status + ' ' + sv.headers.get('content-type') : String(sv)); if (sv instanceof Response) await sv.body?.cancel(); }
    const url = cloud.expiringUrl(ref, f.kind === 'video' ? 'stream' : 'original', Date.now() + 20_000)!;
    const ok = await status(url); say(ok.s === 200, f.kind + ': private_download_url works before expiry', String(ok.s));
    const rg = await status(url, { Range: 'bytes=0-99' }); say(rg.s === 206, f.kind + ': HTTP Range on the expiring URL (seek)', rg.s + ' ' + (rg.h.get('content-range') ?? ''));
    const inline = (ok.h.get('content-disposition') ?? ''); say(f.kind !== 'video' || !/attachment/i.test(inline), f.kind + ': playable inline', inline || 'no content-disposition');
    console.log('     waiting for expiry…'); await new Promise((r) => setTimeout(r, 26_000));
    const late = await status(url); say(late.s >= 400, f.kind + ': the same URL is refused after expiry', String(late.s));
    const fresh = await status(cloud.expiringUrl(ref, 'original', Date.now() + 60_000)!); say(fresh.s === 200, f.kind + ': a refreshed URL works');
  }
  const u: any = await cloudinary.api.usage(); console.log('\nAccount usage now: plan=' + u.plan + ' credits=' + JSON.stringify(u.credits) + ' storage=' + JSON.stringify(u.storage) + ' bandwidth=' + JSON.stringify(u.bandwidth));
} finally { for (const f of files) await cloud.destroy(f.publicId, f.kind).catch((x) => console.log('cleanup failed for ' + f.publicId + ': ' + String(x?.message))); await cloudinary.api.delete_folder(folder).catch((x: any) => console.log('spike folder left behind: ' + String(x?.error?.message ?? x?.message))); }
console.log(bad ? '\n' + bad + ' checks FAILED. Do not enable client uploads until docs/SECURITY.md §Media has been re-evaluated.' : '\nAll checks passed. Record the date and this output in docs/COST_AND_LIMITS.md.');
process.exit(bad ? 1 : 0);
