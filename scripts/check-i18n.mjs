// Lists Vietnamese strings that have no English entry:
//  1. t('…') / tr('…') in the interface. Strings that reach t() through a variable (status labels, navigation) cannot be
//     seen statically; they are listed by hand in the dictionaries.
//  2. Messages the server returns: fail(…), new AppError(…), { message: … } and schema messages. Those are translated in
//     one place, src/lib/say.ts. A joined message such as 'Đã lưu ' + n + ' dòng' needs an entry 'Đã lưu {a} dòng'.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';

const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(p) ? [p] : []; });
const VI = /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i;
const parse = (f, s) => ts.createSourceFile(f, s, ts.ScriptTarget.Latest, true, f.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const isText = (e) => ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e);

const has = new Set();
for (const f of readdirSync('src/lib').filter((x) => /^i18n\.en/.test(x))) {
  const visit = (n) => { if (ts.isPropertyAssignment(n) && (ts.isStringLiteral(n.name) || ts.isIdentifier(n.name))) has.add(n.name.text); ts.forEachChild(n, visit); };
  visit(parse(f, readFileSync('src/lib/' + f, 'utf8')));
}
const ui = new Map(), server = new Map();
/** 'a' + x + 'b' → 'a{a}b'; anything that is not literal text becomes the next placeholder. */
const pattern = (e) => {
  const parts = [], flat = (x) => { if (ts.isParenthesizedExpression(x)) return flat(x.expression); if (ts.isBinaryExpression(x) && x.operatorToken.kind === ts.SyntaxKind.PlusToken) { flat(x.left); flat(x.right); } else if (isText(x)) parts.push(x.text); else if (ts.isTemplateExpression(x)) { parts.push(x.head.text); for (const s of x.templateSpans) parts.push(null, s.literal.text); } else parts.push(null); };
  flat(e); let n = 0; return parts.map((p) => p ?? '{' + 'abcdef'[n++] + '}').join('').replace(/({[a-f]}){2,}/g, '{a}');
};
for (const f of walk('src')) {
  if (/i18n\.en|[\\/]content[\\/]|[\\/]legal[\\/]|modules[\\/]demo|growth[\\/]sample/.test(f)) continue;
  const add = (m, k) => { if (!m.has(k)) m.set(k, f); };
  const server1 = (e) => {
    if (!e) return;
    if (ts.isParenthesizedExpression(e)) return server1(e.expression);
    if (ts.isConditionalExpression(e)) { server1(e.whenTrue); return server1(e.whenFalse); }
    if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken) return server1(e.right);
    if (isText(e)) { if (VI.test(e.text)) add(server, e.text); return; }
    if ((ts.isBinaryExpression(e) || ts.isTemplateExpression(e)) && VI.test(pattern(e))) add(server, pattern(e));
  };
  const visit = (n) => {
    if (ts.isCallExpression(n)) {
      const fn = n.expression.getText(), [first, second, third] = n.arguments;
      if ((fn === 't' || fn === 'tr') && first && isText(first) && VI.test(first.text)) add(ui, first.text);
      if (fn === 'fail') { server1(second); if (third && ts.isObjectLiteralExpression(third)) third.properties.forEach((p) => server1(p.initializer)); }
      if (!/[\\/]components[\\/]/.test(f) && (/\.(min|max|regex|refine|email|url|int|length|positive)$/.test(fn) || /^V\./.test(fn))) n.arguments.forEach((x) => isText(x) && server1(x));
    }
    if (ts.isNewExpression(n) && n.expression.getText() === 'AppError') server1(n.arguments?.[1]);
    if (ts.isPropertyAssignment(n) && n.name.getText() === 'message' && !/[\\/]components[\\/]/.test(f)) server1(n.initializer);
    ts.forEachChild(n, visit);
  };
  visit(parse(f, readFileSync(f, 'utf8')));
}
const miss = (m) => [...m].filter(([k]) => !has.has(k)), a = miss(ui), b = miss(server);
if (process.argv.includes('--list')) for (const [k, f] of [...a, ...b]) console.log(JSON.stringify(k) + '\t' + f);
console.log(`interface: ${ui.size} strings, ${a.length} missing; server messages: ${server.size}, ${b.length} missing`);
process.exit((a.length || b.length) && process.argv.includes('--strict') ? 1 : 0);
