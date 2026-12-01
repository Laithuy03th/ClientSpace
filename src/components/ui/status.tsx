'use client';
import type { ReactNode } from 'react';
import { AlertTriangle, Check, ChevronRight, Clock, Eye, Inbox, Info, Lock, PencilLine, X } from 'lucide-react';
import { useT } from '../i18n-client';
import { Badge, type Tone } from './display';

const S = 12;
/** One place that decides colour + icon + wording for every status, so none relies on colour alone. */
const STATUS: Record<string, [Tone, ReactNode, string]> = {
  planned: ['neutral', <Clock key="i" size={S} />, 'Lên kế hoạch'], active: ['info', <ChevronRight key="i" size={S} />, 'Đang làm'], waiting_client: ['warn', <Clock key="i" size={S} />, 'Chờ khách'], on_hold: ['neutral', <Lock key="i" size={S} />, 'Tạm dừng'], completed: ['ok', <Check key="i" size={S} />, 'Hoàn thành'], archived: ['neutral', <Inbox key="i" size={S} />, 'Lưu trữ'],
  draft: ['neutral', <PencilLine key="i" size={S} />, 'Nháp'], in_review: ['warn', <Eye key="i" size={S} />, 'Đang chờ duyệt'], changes_requested: ['mark', <PencilLine key="i" size={S} />, 'Cần sửa'], approved: ['ok', <Check key="i" size={S} />, 'Đã duyệt'], requested: ['warn', <Clock key="i" size={S} />, 'Chờ quyết định'], canceled: ['neutral', <X key="i" size={S} />, 'Đã thu hồi'], expired: ['neutral', <Clock key="i" size={S} />, 'Hết hạn'],
  submitted: ['mark', <Inbox key="i" size={S} />, 'Mới gửi'], needs_info: ['warn', <Info key="i" size={S} />, 'Cần bổ sung'], accepted: ['ok', <Check key="i" size={S} />, 'Đã nhận'], rejected: ['bad', <X key="i" size={S} />, 'Từ chối'], in_progress: ['info', <ChevronRight key="i" size={S} />, 'Đang làm'], delivered: ['ok', <Check key="i" size={S} />, 'Đã giao'], closed: ['neutral', <Check key="i" size={S} />, 'Đã đóng'],
  sent: ['warn', <Clock key="i" size={S} />, 'Chờ khách'], superseded: ['neutral', <X key="i" size={S} />, 'Đã thay bản mới'], issued: ['warn', <Clock key="i" size={S} />, 'Chờ thanh toán'], partially_paid: ['info', <ChevronRight key="i" size={S} />, 'Trả một phần'], paid: ['ok', <Check key="i" size={S} />, 'Đã thanh toán'], overdue: ['bad', <AlertTriangle key="i" size={S} />, 'Quá hạn'], void: ['neutral', <X key="i" size={S} />, 'Đã huỷ'],
  pending_verification: ['warn', <Clock key="i" size={S} />, 'Chờ đối soát'], confirmed: ['ok', <Check key="i" size={S} />, 'Đã xác nhận'], created: ['neutral', <Clock key="i" size={S} />, 'Chờ chuyển khoản'], refunded: ['bad', <X key="i" size={S} />, 'Đã hoàn'], unmatched: ['warn', <AlertTriangle key="i" size={S} />, 'Chưa khớp'], reversed: ['bad', <X key="i" size={S} />, 'Đã đảo'],
  open: ['mark', <PencilLine key="i" size={S} />, 'Đang mở'], resolved: ['ok', <Check key="i" size={S} />, 'Đã xử lý'], done: ['ok', <Check key="i" size={S} />, 'Xong'], todo: ['neutral', <Clock key="i" size={S} />, 'Cần làm'], doing: ['info', <ChevronRight key="i" size={S} />, 'Đang làm'], review: ['warn', <Eye key="i" size={S} />, 'Chờ kiểm tra'],
  free: ['neutral', null, 'Miễn phí'], trialing: ['info', <Clock key="i" size={S} />, 'Dùng thử'], grace: ['warn', <AlertTriangle key="i" size={S} />, 'Gia hạn thêm'], suspended: ['bad', <Lock key="i" size={S} />, 'Tạm ngưng'], closing: ['bad', <Clock key="i" size={S} />, 'Đang đóng'], left: ['neutral', null, 'Đã rời'],
  pending: ['warn', <Clock key="i" size={S} />, 'Đang chờ'], running: ['info', <ChevronRight key="i" size={S} />, 'Đang chạy'], succeeded: ['ok', <Check key="i" size={S} />, 'Xong'], retry_wait: ['warn', <Clock key="i" size={S} />, 'Chờ thử lại'], dead_letter: ['bad', <AlertTriangle key="i" size={S} />, 'Thất bại'], invited: ['warn', <Clock key="i" size={S} />, 'Đã mời'], none: ['neutral', null, 'Chưa mời'], revoked: ['neutral', <X key="i" size={S} />, 'Đã thu hồi'], failed: ['bad', <AlertTriangle key="i" size={S} />, 'Lỗi'], ready: ['ok', <Check key="i" size={S} />, 'Sẵn sàng'], processing: ['info', <Clock key="i" size={S} />, 'Đang xử lý'], deletion_pending: ['bad', <Clock key="i" size={S} />, 'Chờ xoá'],
  skipped: ['neutral', null, 'Không gửi'], queued: ['warn', null, 'Đang chờ'], suppressed: ['neutral', null, 'Bị chặn'], delivered_wh: ['ok', null, 'Đã giao'], new: ['mark', null, 'Mới'], waiting: ['info', null, 'Chờ người dùng'], finalized: ['ok', <Check key="i" size={S} />, 'Xong'], unpublished: ['neutral', <Lock key="i" size={S} />, 'Chưa gửi khách'],
};
export function Status({ s }: { s: string }) {
  const t = useT();
  const [tone, icon, label] = STATUS[s] ?? ['neutral', null, s];
  return <Badge tone={tone} icon={icon}>{t(label)}</Badge>;
}
export const statusLabel = (s: string) => STATUS[s]?.[2] ?? s;
