import { pageAuth } from '@/lib/page';
import { Card, Notice } from '@/components/ui/display';
import { ActionButton } from '@/components/ui/form';
import { deletionAction } from '@/modules/auth/actions';
import { fmtDate } from '@/lib/time';
import { col } from '@/lib/db';
import { env } from '@/lib/env';
import { ExportMe } from '@/components/export-me';
import { CopyButton } from '@/components/ui/form';
export const metadata = { title: 'Dữ liệu' };
export default async function Data() {
  const { user: u } = await pageAuth(), refs = await (await col('referrals')).find({ referrerId: u._id }).toArray(), cps = await (await col('coupons')).find({ _id: { $in: refs.map((r) => r.couponId!).filter(Boolean) } }).toArray(), link = env().APP_URL + '/signup?ref=' + u.referralCode;
  return <div className="space-y-6"><Card className="p-6"><h2 className="mb-1 text-xl">Giới thiệu bạn bè</h2><p className="mb-3 text-muted">Khi người bạn giới thiệu có khoản thanh toán đầu tiên được xác nhận, bạn nhận mã giảm 20% cho một đơn. Không tính người cùng workspace với bạn.</p><div className="flex gap-2"><input readOnly aria-label="Link giới thiệu" className="field num" value={link} /><CopyButton text={link}>Sao chép</CopyButton></div><p className="mt-3 text-sm">{refs.length} người đã đăng ký, {refs.filter((r) => r.status === 'rewarded').length} đã tính thưởng.{cps.map((c) => <span key={c.code} className="num ml-2 rounded bg-sunken px-2">{c.code}{c.redeemed ? ' (đã dùng)' : ''}</span>)}</p></Card><Card className="p-6"><h2 className="mb-1 text-xl">Dữ liệu của bạn</h2><p className="mb-4 max-w-[64ch] text-muted">Một tệp JSON gồm hồ sơ, phiên đăng nhập, vai trò, bình luận, quyết định duyệt và giờ làm của riêng bạn ở mọi workspace. Không kèm dữ liệu của người khác hay mật khẩu.</p><ExportMe /></Card><Card className="p-6"><h2 className="mb-1 text-xl">Xoá tài khoản</h2>{u.status === 'deletion_requested' ? <Notice tone="warn" title={'Tài khoản sẽ bị xoá ngày ' + fmtDate(u.deletionAt, u.timezone)} action={<ActionButton action={deletionAction} data={{ cancel: true }} size="md">Huỷ yêu cầu</ActionButton>} /> : <><p className="mb-4 max-w-[64ch] text-muted">Sau 14 ngày, thông tin nhận dạng bị xoá và mọi phiên đăng xuất. Góp ý và quyết định duyệt bạn đã để lại được giữ dưới tên “Người dùng đã xoá” vì thuộc hồ sơ của studio và khách hàng. Nếu đang sở hữu workspace, bạn cần chuyển quyền hoặc đóng trước.</p>{!u.isDemo && <ActionButton action={deletionAction} data={{ cancel: false }} variant="danger" size="md" confirm="Yêu cầu xoá tài khoản này?">Yêu cầu xoá tài khoản</ActionButton>}</>}</Card></div>;
}
