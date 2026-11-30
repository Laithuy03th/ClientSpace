// Draws the synthetic demo artwork shipped in seed-assets/ (no stock images, no real brands). Needs Edge or Chrome.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const out = path.resolve('seed-assets');
mkdirSync(out, { recursive: true });
const f = (p) => 'data:font/woff2;base64,' + readFileSync(path.resolve('node_modules', p)).toString('base64');
const BG = '@fontsource-variable/bricolage-grotesque/files/bricolage-grotesque-', BV = '@fontsource/be-vietnam-pro/files/be-vietnam-pro-';
const face = (n, p, w) => ['latin', 'vietnamese'].map((s) => `@font-face{font-family:${n};src:url(${f(p.replace('%', s))});font-weight:${w};unicode-range:${s === 'latin' ? 'U+0000-00FF,U+2013-2026' : 'U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01B0,U+0300-0309,U+1EA0-1EF9,U+20AB'}}`).join('');
const css = face('D', BG + '%-opsz-normal.woff2', '200 800') + face('B', BV + '%-400-normal.woff2', 400) + face('B', BV + '%-600-normal.woff2', 600) + '*{box-sizing:border-box;margin:0}body{font-family:B;overflow:hidden}h1,h2,b.d{font-family:D;font-weight:700;letter-spacing:-.03em;line-height:.92}';
const leaf = (x, y, r, s, c) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})"><path d="M0 0C60-70 70-190 0-300C-70-190-60-70 0 0Z" fill="${c}"/><path d="M0-10V-280" stroke="#0003" stroke-width="5"/></g>`;
const tea = (v) => `<body style="width:1600px;height:2000px;background:${v === 1 ? '#dfe6d3' : '#1f3b2c'};position:relative;color:${v === 1 ? '#3f5a45' : '#f3ead2'}">
<svg width="1600" height="2000" style="position:absolute">${v === 1 ? '<circle cx="800" cy="1150" r="470" fill="#c9d4b6"/>' : '<circle cx="800" cy="1180" r="560" fill="#d9a441"/>'}
${[-62, -34, -8, 18, 46, 70].map((r, i) => leaf(800, v === 1 ? 1500 : 1560, r, v === 1 ? 1.9 : 2.5, (v === 1 ? ['#7d9a74', '#8daa80', '#6f8f69'] : ['#2f6b45', '#3f8456', '#245538'])[i % 3])).join('')}
<rect x="${v === 1 ? 590 : 560}" y="1390" width="${v === 1 ? 420 : 480}" height="${v === 1 ? 420 : 460}" rx="26" fill="${v === 1 ? '#f4f1e6' : '#f3ead2'}"/><rect x="${v === 1 ? 590 : 560}" y="1390" width="${v === 1 ? 420 : 480}" height="70" rx="26" fill="${v === 1 ? '#8a6f4d' : '#8c4a24'}"/>
<text x="800" y="1640" text-anchor="middle" font-family="D" font-weight="800" font-size="96" fill="#1f3b2c">Mộc Trà</text><text x="800" y="1710" text-anchor="middle" font-family="B" font-size="34" fill="#5a6b52">Ô long sương · 120g</text></svg>
<h1 style="position:absolute;left:110px;top:${v === 1 ? 150 : 120}px;font-size:${v === 1 ? 128 : 236}px;width:1400px">${v === 1 ? 'Sớm mai trên đồi' : 'Sớm mai<br>trên đồi'}</h1>
<p style="position:absolute;left:116px;top:${v === 1 ? 300 : 600}px;font-size:${v === 1 ? 30 : 44}px;width:640px;line-height:1.4;opacity:${v === 1 ? 0.6 : 0.9}">Trà hái lúc sương chưa tan, sao tay trong ngày.</p>
<p style="position:absolute;right:110px;bottom:90px;font-size:${v === 1 ? 26 : 34}px;text-align:right">Mở bán 12.12<br><b style="font-weight:600">moctra.example</b></p></body>`;
const logo = `<body style="width:1600px;height:1200px;background:#f3ead2;display:grid;grid-template:1fr 1fr/1.35fr 1fr;color:#1f3b2c"><div style="grid-row:span 2;display:grid;place-items:center;align-content:center;gap:50px"><svg width="330" height="400" viewBox="-165 -340 330 400">${leaf(0, 20, -38, 1, '#3f8456')}${leaf(0, 20, 38, 1, '#2f6b45')}${leaf(0, 20, 0, 1.15, '#1f3b2c')}</svg><b class="d" style="font-size:190px">Mộc Trà</b></div><div style="background:#1f3b2c;display:grid;place-items:center"><b class="d" style="font-size:110px;color:#d9a441">Mộc Trà</b></div><div style="display:grid;grid-template-columns:repeat(4,1fr)">${['#1f3b2c', '#3f8456', '#d9a441', '#8c4a24'].map((c) => `<div style="background:${c};padding:24px;color:#fff;display:flex;align-items:end;font-size:24px">${c}</div>`).join('')}</div></body>`;
const key = (v) => `<body style="width:1920px;height:1080px;background:#141026;position:relative;color:#fff"><svg width="1920" height="1080" style="position:absolute">${Array.from({ length: 34 }, (_, i) => `<rect x="${60 + i * 54}" y="${540 - (120 + 330 * Math.abs(Math.sin(i * 0.55 + v)))}" width="30" height="${2 * (120 + 330 * Math.abs(Math.sin(i * 0.55 + v)))}" rx="15" fill="${['#ff5d3a', '#ffb52e', '#37c9b5', '#7c5cff'][i % 4]}" opacity="${v === 1 ? 0.55 : 0.95}"/>`).join('')}</svg><div style="position:absolute;left:96px;bottom:84px;background:#141026;padding:30px 44px"><h1 style="font-size:${v === 1 ? 150 : 210}px">Nhịp 2026</h1><p style="font-size:38px;margin-top:22px">Đêm nhạc điện tử · 20.12 · Nhà kho 9</p></div></body>`;
const web = `<body style="width:1440px;height:2100px;background:#fbf7ee;color:#2b2115"><div style="display:flex;justify-content:space-between;padding:36px 80px;font-size:22px"><b class="d" style="font-size:38px">Nếp Cái</b><span>Sản phẩm &nbsp; Câu chuyện &nbsp; Đặt hàng</span></div><div style="padding:80px;display:grid;grid-template-columns:1.1fr 1fr;gap:70px;align-items:center"><div><h1 style="font-size:150px">Gạo của một mùa.</h1><p style="font-size:30px;line-height:1.5;margin:36px 0;max-width:560px">Gạo nếp trồng một vụ mỗi năm, xay theo đơn để giữ hương.</p><span style="background:#b3462c;color:#fff;padding:26px 44px;border-radius:99px;font-size:28px;font-weight:600">Đặt mùa mới</span></div><svg viewBox="0 0 560 640">${Array.from({ length: 40 }, (_, i) => `<ellipse cx="${60 + (i % 8) * 62}" cy="${80 + Math.floor(i / 8) * 118}" rx="20" ry="46" transform="rotate(${(i * 37) % 90 - 45} ${60 + (i % 8) * 62} ${80 + Math.floor(i / 8) * 118})" fill="${['#e8d5a8', '#f0e2bf', '#d9bd7e'][i % 3]}"/>`).join('')}</svg></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:30px;padding:30px 80px">${['Nếp hạt tròn', 'Nếp lứt', 'Bột nếp'].map((t, i) => `<div style="background:${['#ecd9ac', '#d7c8a4', '#f3e8cf'][i]};border-radius:26px;padding:36px;height:470px;display:flex;flex-direction:column;justify-content:flex-end"><b class="d" style="font-size:48px">${t}</b><span style="font-size:24px;margin-top:10px">1 kg · ${[95, 110, 78][i]}.000₫</span></div>`).join('')}</div><div style="background:#2b2115;color:#fbf7ee;margin-top:50px;padding:90px 80px"><h2 style="font-size:84px">Từ ruộng tới bếp, 14 ngày.</h2></div></body>`;
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'msedge' });
const shot = async (name, html, w, h) => { const p = await browser.newPage({ viewport: { width: w, height: h } }); await p.setContent('<meta charset="utf-8"><style>' + css + '</style>' + html); await p.evaluate(() => document.fonts.ready); await p.waitForTimeout(150); await p.screenshot({ path: path.join(out, name), type: 'jpeg', quality: 88 }); await p.close(); console.log(name); };
await shot('moctra-poster-v1.jpg', tea(1), 1600, 2000); await shot('moctra-poster-v2.jpg', tea(2), 1600, 2000); await shot('moctra-logo.jpg', logo, 1600, 1200);
await shot('nhip-key-v1.jpg', key(1), 1920, 1080); await shot('nhip-key-v2.jpg', key(2), 1920, 1080); await shot('nepcai-landing.jpg', web, 1440, 2100);
for (const v of [1, 2]) {
  const p = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await p.setContent('<style>' + css + '</style><canvas id="c" width="1280" height="720"></canvas>');
  const b64 = await p.evaluate(async (v) => {
    const c = document.getElementById('c'), x = c.getContext('2d'), C = ['#ff5d3a', '#ffb52e', '#37c9b5', '#7c5cff'];
    await Promise.all([document.fonts.load('700 120px D', 'Nhịp 2026'), document.fonts.load('400 22px B', 'Bản dựng thử dữ liệu tổng hợp')]); await document.fonts.ready;
    const draw = (t) => {
      x.fillStyle = '#141026'; x.fillRect(0, 0, 1280, 720);
      for (let i = 0; i < 24; i++) { const h = 60 + 220 * Math.abs(Math.sin(i * 0.6 + t * (v === 1 ? 1.4 : 2.6))); x.globalAlpha = v === 1 ? 0.6 : 1; x.fillStyle = C[i % 4]; x.beginPath(); x.roundRect(40 + i * 51, 360 - h, 28, h * 2, 14); x.fill(); }
      x.globalAlpha = 1; x.fillStyle = '#fff'; x.font = '700 ' + (v === 1 ? 110 : 150) + 'px D'; x.textAlign = 'center';
      const s = t < 2 ? 'Nhịp 2026' : t < 4.5 ? '20.12' : 'Nhà kho 9'; const k = (t < 2 ? t : t < 4.5 ? t - 2 : t - 4.5);
      x.globalAlpha = Math.min(1, k * 2.5); x.fillStyle = '#141026dd'; x.fillRect(270, 270, 740, 190); x.fillStyle = '#fff'; x.fillText(s, 640, 405 + (1 - Math.min(1, k * 2)) * 30); x.globalAlpha = 1;
      x.font = '400 22px B'; x.fillText('Bản dựng thử ' + v + ' · dữ liệu tổng hợp', 640, 690);
    };
    const mime = ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9'].find((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(c.captureStream(30), { mimeType: mime, videoBitsPerSecond: 1_400_000 }), parts = [];
    rec.ondataavailable = (e) => parts.push(e.data);
    const done = new Promise((r) => { rec.onstop = r; });
    draw(0); rec.start(); const t0 = performance.now();
    await new Promise((r) => { const tick = () => { const t = (performance.now() - t0) / 1000; draw(t); if (t < 8) requestAnimationFrame(tick); else r(); }; tick(); });
    rec.stop(); await done;
    const buf = new Uint8Array(await new Blob(parts).arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 8192) s += String.fromCharCode(...buf.subarray(i, i + 8192));
    draw(2.9); return { mime, b64: btoa(s), poster: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
  }, v);
  const ext = b64.mime.includes('mp4') ? 'mp4' : 'webm';
  writeFileSync(path.join(out, `nhip-teaser-v${v}.${ext}`), Buffer.from(b64.b64, 'base64')); writeFileSync(path.join(out, `nhip-teaser-v${v}.poster.jpg`), Buffer.from(b64.poster, 'base64'));
  console.log(`nhip-teaser-v${v}.${ext}`, b64.mime); await p.close();
}
await browser.close();
