// Validates docs/matrix/status.mjs against the master prompt and the repository, and (with --write) regenerates docs/FEATURE_MATRIX.md.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import rows, { EV, EXT } from '../docs/matrix/status.mjs';
const NAME = { V: 'verified', I: 'implemented_unverified', P: 'in_progress', N: 'not_started', B: 'blocked_external', D: 'deferred_by_owner' };
const spec = [...readFileSync('ClientSpace_Master_Prompt_Claude_V2.md', 'utf8').matchAll(/^\| ([A-Z]{3,4}-\d{2}) \| (P[0-2]) \| (★?|Core|Assist)\s*\| (.+?) \| (.+?) \|\s*$/gm)].map((m) => ({ id: m[1], p: m[2], star: m[3] === '★', mode: m[3] === '★' ? '' : m[3], title: m[4].trim(), accept: m[5].trim() }));
const heads = Object.fromEntries([...readFileSync('ClientSpace_Master_Prompt_Claude_V2.md', 'utf8').matchAll(/^### ([A-Z]{3,4}) — (.+)$/gm)].map((m) => [m[1], m[2].trim()]));
const bad = [], text = new Map(), src = (f) => text.get(f) ?? text.set(f, existsSync(f) ? readFileSync(f, 'utf8') : '').get(f);
if (spec.length !== 362) bad.push('spec has ' + spec.length + ' ids, expected 362');
for (const s of spec) if (!rows[s.id]) bad.push(s.id + ' is missing');
for (const id of Object.keys(rows)) if (!spec.some((s) => s.id === id)) bad.push(id + ' is not in the spec');
for (const s of spec) if (s.mode && !EXT[s.id]) bad.push(s.id + ' has no extends/wave');
for (const id of Object.keys(EXT)) if (!spec.find((s) => s.id === id)?.mode) bad.push(id + ' is not a V2 id');
const cite = (e) => e.split(';').map((x) => x.trim()).filter(Boolean).map((x) => { const i = x.indexOf(':'); return i < 0 ? [x, ''] : [x.slice(0, i), x.slice(i + 1).trim()]; });
for (const [id, [st, , code, , ev, gap]] of Object.entries(rows)) {
  if (!NAME[st]) bad.push(id + ' has an unknown status');
  if (st === 'D') bad.push(id + ': only the owner sets deferred_by_owner');
  if (st === 'V' && !ev) bad.push(id + ' is verified without evidence');
  if (st !== 'V' && !gap) bad.push(id + ' needs a reason');
  for (const c of code.split(',').map((x) => x.trim())) if (/^(src|scripts|docs|public|\.gitlab|render)/.test(c) && !existsSync(c)) bad.push(id + ': no such path ' + c);
  for (const [k, frag] of cite(ev)) { if (!EV[k]) bad.push(id + ': unknown evidence ' + k); else if (!src(EV[k])) bad.push(id + ': missing ' + EV[k]); else if (frag && !src(EV[k]).includes(frag)) bad.push(id + ': "' + frag + '" not found in ' + EV[k]); }
}
const count = (f) => spec.filter((s) => f(s, rows[s.id]?.[0])).length, ST = ['V', 'I', 'P', 'B', 'N', 'D'];
const table = [['Ưu tiên', ...ST.map((s) => NAME[s]), 'tổng'], ...['P0', 'P1', 'P2'].map((p) => [p, ...ST.map((x) => count((s, st) => s.p === p && st === x)), count((s) => s.p === p)]), ['V2', ...ST.map((x) => count((s, st) => !!s.mode && st === x)), count((s) => !!s.mode)], ['★', ...ST.map((x) => count((s, st) => s.star && st === x)), count((s) => s.star)], ['Tổng', ...ST.map((x) => count((_s, st) => st === x)), spec.length]];
if (process.argv.includes('--write') && !bad.length) {
  const md = (r) => '| ' + r.join(' | ') + ' |', esc = (x) => String(x || '—').replace(/\|/g, '\\|');
  const out = ['# FEATURE MATRIX', '', 'Tệp này được sinh từ `docs/matrix/status.mjs` bằng `npm run check:matrix -- --write`. Đừng sửa tay.', '', '`verified` nghĩa là tiêu chí nghiệm thu có test hoặc lần chạy được dẫn ở cột Bằng chứng. `implemented_unverified`: code và màn hình đã chạy nhưng chưa có bằng chứng đủ cho tiêu chí. `blocked_external`: cần tài khoản, hợp đồng hoặc hạ tầng chưa có.', '', '## Tổng hợp', '', md(table[0]), md(table[0].map(() => '---')), ...table.slice(1).map(md), '', '## Ký hiệu bằng chứng', '', ...Object.entries(EV).map(([k, v]) => '- `' + k + '` = ' + v), '', 'Cách chạy và kết quả gần nhất: xem [STATUS.md](STATUS.md).', '', '## Chưa verified', '', md(['ID', 'Ưu tiên', 'Trạng thái', 'Lý do']), md(['---', '---', '---', '---']), ...spec.filter((s) => rows[s.id][0] !== 'V').map((s) => md([s.id, s.p, NAME[rows[s.id][0]], esc(rows[s.id][5])])), ''];
  for (const g of [...new Set(spec.map((s) => s.id.split('-')[0]))]) {
    out.push('## ' + g + ' — ' + (heads[g] ?? ''), '', md(['ID', 'Ưu tiên', 'Yêu cầu', 'Trạng thái', 'Màn hình', 'Service / code', 'Dữ liệu', 'Bằng chứng', 'Dependency / giới hạn']), md(Array(9).fill('---')));
    for (const s of spec.filter((x) => x.id.startsWith(g + '-'))) { const [st, scr, code, data, ev, gap] = rows[s.id]; out.push(md([s.id, s.p + (s.star ? ' ★' : s.mode ? ' ' + s.mode + ' ' + EXT[s.id][1] : ''), esc(s.title) + (s.mode ? ' (mở rộng ' + EXT[s.id][0] + ')' : ''), NAME[st], esc(scr), esc(code), esc(data), esc(ev), gap ? esc(gap) : '—'])); }
    out.push('');
  }
  writeFileSync('docs/FEATURE_MATRIX.md', out.join('\n'));
}
for (const r of table) console.log(r.map((x, i) => (i ? String(x).padStart(23) : String(x).padEnd(8))).join(''));
console.log(bad.length ? '\n' + bad.join('\n') + '\n' + bad.length + ' problems' : '\nmatrix is consistent');
process.exit(bad.length ? 1 : 0);
