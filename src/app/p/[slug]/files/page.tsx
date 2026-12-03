import { Download, Files as F, Lock } from 'lucide-react';
import { one, pageClient, type SP } from '@/lib/page';
import { getT } from '@/lib/locale';
import { col, eq } from '@/lib/db';
import { scopedProjectIds } from '@/lib/context';
import { listAssets } from '@/modules/media/service';
import { handoverGate } from '@/modules/proofing/versions';
import { Badge, btn, Card, CardHead, Empty, LinkButton } from '@/components/ui/display';
import { FilterSearch } from '@/components/ui/form';
import { formatMoney } from '@/lib/money';
import { fmtBytes } from '@/lib/time';
import Link from 'next/link';
export default async function PortalFiles({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: SP }) {
  const { slug } = await params, ctx = await pageClient(slug), t = await getT(), q = one((await searchParams).q), ids = await scopedProjectIds(ctx), w = { workspaceId: ctx.ws._id, projectId: { $in: ids } }, l = ctx.user.locale;
  const ds = await (await col('deliverables')).find({ ...w, deletedAt: null, status: 'approved' }).toArray(), vs = await (await col('assetVersions')).find({ _id: { $in: ds.map((d) => d.approvedVersionId!).filter(Boolean) } }).toArray(), as = await (await col('mediaAssets')).find({ _id: { $in: vs.map((v) => v.assetId) } }).toArray(), ps = await (await col('projects')).find({ _id: { $in: ids } }, { projection: { name: 1 } }).toArray(), gates = await Promise.all(ds.map((d) => handoverGate(d))), shared = (await listAssets(ctx, { q })).rows, fin = ctx.billingOrgIds.length > 0;
  return (
    <><h1 className="mb-6 text-3xl">{t('Tệp')}</h1>
      <Card className="mb-8"><CardHead title={t('Bàn giao')} sub={t('Tải từng tệp của bản đã duyệt.')} />{ds.length ? <ul className="divide-y divide-line">{ds.map((d, i) => { const v = vs.find((x) => eq(x._id, d.approvedVersionId)), a = v && as.find((x) => eq(x._id, v.assetId)), g = gates[i]; return <li key={String(d._id)} className="flex flex-wrap items-center gap-4 px-5 py-4">{a && <img src={'/api/media/' + a._id + '/content?r=thumb&as=client'} alt="" className="size-16 flex-none rounded-md bg-[#2b2d2f] object-contain" />}<span className="min-w-0 flex-1 basis-48"><span className="block font-semibold">{d.title} <span className="num text-muted">v{v?.number}</span></span><span className="block text-sm text-muted">{ps.find((p) => eq(p._id, d.projectId))?.name}{a && ' · ' + a.format.toUpperCase() + ' ' + fmtBytes(a.bytes)}</span></span>{!g.locked && a ? <a className={btn('brand', 'md')} href={'/api/media/' + a._id + '/content?r=original&dl=1&as=client'}><Download size={16} />{t('Tải về')}</a> : <span className="text-right"><Badge tone="warn" icon={<Lock size={11} />}>{t('Chờ thanh toán')}</Badge>{fin && g.dueMinor > 0 && <Link className="mt-1 block text-sm underline underline-offset-4" href={'/p/' + slug + '/invoices'}>{t('Còn')} {formatMoney(g.dueMinor, g.currency, l)}</Link>}</span>}</li>; })}</ul> : <Empty icon={<F size={20} />} title={t('Chưa có tệp bàn giao')} body={t('Tệp gốc xuất hiện ở đây sau khi bạn duyệt sản phẩm.')} />}</Card>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl">{t('Tài liệu chia sẻ')}</h2><FilterSearch placeholder={t('Tìm tệp')} value={q} /></div>
      {shared.length ? <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">{shared.map((a) => <li key={String(a._id)} className="overflow-hidden rounded-lg border border-line bg-surface"><a href={'/api/media/' + a._id + '/content?r=original&dl=1&as=client'}>{a.kind === 'image' ? <img src={'/api/media/' + a._id + '/content?r=thumb&as=client'} alt="" className="aspect-square w-full bg-sunken object-cover" /> : <span className="grid aspect-square place-items-center bg-sunken uppercase">{a.format}</span>}<span className="block truncate p-3 text-base">{a.name}</span></a></li>)}</ul> : <p className="text-muted">{q ? t('Không có tệp nào khớp.') : t('Chưa có tài liệu nào được chia sẻ.')}{q && <> <LinkButton variant="link" href={'/p/' + slug + '/files'}>{t('Bỏ lọc')}</LinkButton></>}</p>}</>
  );
}
