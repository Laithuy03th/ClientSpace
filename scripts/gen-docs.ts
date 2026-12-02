// Regenerates the parts of PERMISSIONS.md and DATA_MODEL.md that must not drift from the code.
// npm run docs:gen
import { readFileSync, writeFileSync } from 'node:fs';
import { GRANTABLE, OWNER_ONLY, PERMS, ROLE_PERMS, type Perm } from '../src/lib/permissions';
import { INDEXES } from '../src/lib/indexes';
import { TENANT_COLLECTIONS } from '../src/lib/schema';

const put = (file: string, name: string, body: string) => {
  const s = readFileSync(file, 'utf8'), a = '<!-- gen:' + name + ' -->', b = '<!-- /gen:' + name + ' -->', i = s.indexOf(a), j = s.indexOf(b);
  if (i < 0 || j < 0) throw new Error('marker ' + name + ' missing in ' + file);
  writeFileSync(file, s.slice(0, i + a.length) + '\n' + body + '\n' + s.slice(j));
};
const y = (x: boolean) => (x ? 'có' : '—');
put('docs/PERMISSIONS.md', 'roles', ['| Quyền | Nghĩa | Owner | Admin | Manager | Member | Cấp riêng được |', '|---|---|---|---|---|---|---|', ...(Object.entries(PERMS) as [Perm, string][]).map(([k, v]) => `| \`${k}\` | ${v} | ${y(ROLE_PERMS.owner.includes(k))} | ${y(ROLE_PERMS.admin.includes(k))} | ${y(ROLE_PERMS.manager.includes(k))} | ${y(ROLE_PERMS.member.includes(k))} | ${OWNER_ONLY.includes(k) ? 'không, chỉ owner' : y(GRANTABLE.includes(k))} |`)].join('\n'));

// The V2 collections live in schema.v2.ts; both files are read as one.
const src = readFileSync('src/lib/schema.ts', 'utf8') + '\n' + readFileSync('src/lib/schema.v2.ts', 'utf8');
const block = (name: string) => /\{([\s\S]*?)\n\}/.exec(src.slice(src.indexOf('export interface ' + name + ' ')))![1];
const types: Record<string, string> = Object.fromEntries([...(block('Schema') + '\n' + block('SchemaV2')).matchAll(/(\w+): (\w+);/g)].map((m) => [m[1], m[2]]));
const fields = (t: string) => { const m = new RegExp('export interface ' + t + '(?: extends [\\w, ]+)? \\{([\\s\\S]*?)\\n?\\}\\n').exec(src); const one = m ? null : src.split('\n').find((l) => l.startsWith('export interface ' + t + ' ') && l.trimEnd().endsWith('}')), body = m ? m[1] : one ? one.slice(one.indexOf('{') + 1, one.lastIndexOf('}')) : null; return body != null ? [...new Set([...body.replace(/\{[^{}]*\}/g, '').matchAll(/(?:^|[;{]\s*|\n\s*)(\w+)\??:/g)].map((x) => x[1]))] : []; };
const keyText = (k: any) => Object.entries(k).map(([a, b]) => a + (b === -1 ? ' ↓' : '')).join(', ');
put('docs/DATA_MODEL.md', 'collections', Object.keys(types).map((c) => {
  const ix = (INDEXES as any)[c] ?? [], t = fields(types[c]);
  return ['### ' + c, '', (TENANT_COLLECTIONS as readonly string[]).includes(c) ? 'Thuộc workspace (`workspaceId` bắt buộc trong mọi truy vấn).' : 'Cấp nền tảng hoặc cá nhân.', '', t.length ? 'Trường: ' + t.map((x) => '`' + x + '`').join(', ') + '.' : '', '', ...(ix.length ? ['Index: ' + ix.map((i: any) => '`' + keyText(i.key) + '`' + (i.unique ? ' duy nhất' : '') + (i.expireAfterSeconds != null ? ' TTL' : '') + (i.partialFilterExpression ? ' có điều kiện' : '')).join(' · ') + '.'] : ['Index: chỉ `_id`.']), ''].join('\n');
}).join('\n'));
console.log('docs regenerated: ' + Object.keys(types).length + ' collections, ' + Object.keys(PERMS).length + ' permissions');
process.exit(0);
