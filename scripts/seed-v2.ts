/**
 * Adds the V2 decision story (agreed scope, conflicting comments, a change with three choices, a hand-over) to studios
 * that are already seeded. Additive, refuses production, skips a project that already has a scope.
 *   npm run db:v2            → moc-xanh (made by db:rich)
 */
import { closeDb, col, db, type ObjectId } from '../src/lib/db';
import { env } from '../src/lib/env';
import { migrate } from '../src/lib/migrations';
import { buildClientCtx, buildMemberCtx } from '../src/lib/context';
import { buildChain } from '../src/modules/demo/chain';

(env() as { EMAIL_PROVIDER: string }).EMAIL_PROVIDER = 'none';
if (env().APP_ENV === 'production') { console.error('Refused: APP_ENV=production.'); process.exit(1); }
await migrate(await db(), { log: console.log });
const ws = await (await col('workspaces')).findOne({ slug: 'moc-xanh' });
if (!ws) { console.error('Run npm run db:rich first.'); await closeDb(); process.exit(1); }
const fresh = { _id: 'seed', pid: 'seed', authAt: new Date(), createdAt: new Date() } as any;
const user = async (email: string) => (await (await col('users')).findOne({ email }))!;
const M = async () => (await buildMemberCtx(await user('chu@mocxanh.test'), (await (await col('workspaces')).findOne({ _id: ws._id }))!, fresh))!;
const C = (email: string) => async () => (await buildClientCtx(await user(email), (await (await col('workspaces')).findOne({ _id: ws._id }))!, fresh))!;
async function story(project: string, title: string, client: string, o: { second?: string; accept?: boolean }) {
  const p = await (await col('projects')).findOne({ workspaceId: ws!._id, name: project }), d = p && (await (await col('deliverables')).findOne({ workspaceId: ws!._id, projectId: p._id, title, deletedAt: null }));
  if (!p || !d || !d.publishedVersionNumber) { console.log('skip (missing): ' + project); return; }
  if (await (await col('scopeBaselines')).findOne({ projectId: p._id })) { console.log('skip (already has a scope): ' + project); return; }
  await buildChain(M, C(client), { projectId: p._id as ObjectId, deliverableId: d._id, version: d.publishedVersionNumber, accept: o.accept, second: o.second ? C(o.second) : undefined });
  console.log('ok   ' + project + (o.accept ? ' (option accepted)' : ' (choices waiting)'));
}
await story('Rừng Mây: mùa khai trương', 'Poster khai trương', 'khach@mocxanh.test', { second: 'gopy@mocxanh.test' });
await story('Lá Non: bao bì và ra mắt', 'Bao bì bộ ba', 'khach3@mocxanh.test', { accept: true });
// Reminders queued by the story belong to nobody real.
await (await col('jobs')).deleteMany({ workspaceId: ws._id, type: { $in: ['email.notify', 'push.notify'] } });
// Bring the read model up to date directly; no other queued job is touched.
const { project: projectEvent } = await import('../src/modules/decisions/journal');
for (const e of await (await col('domainEvents')).find({ workspaceId: ws._id }).sort({ occurredAt: 1, _id: 1 }).toArray()) await projectEvent(e.eventId);
await closeDb();
