export const NOTIFY_TYPES = {
  mention: 'Nhắc tên bạn', comment: 'Góp ý và trả lời', version: 'Phiên bản mới', review_requested: 'Yêu cầu duyệt', decision: 'Kết quả duyệt', request: 'Yêu cầu dịch vụ', task: 'Công việc được giao', invoice: 'Thanh toán', quote: 'Báo giá và phát sinh', reminder: 'Nhắc hạn', billing: 'Gói ClientSpace', security: 'Bảo mật tài khoản', invite: 'Lời mời', budget: 'Cảnh báo ngân sách', system: 'Hệ thống',
} as const;
export type NotifyType = keyof typeof NOTIFY_TYPES;
/** Essential events cannot be muted. */
export const ESSENTIAL: NotifyType[] = ['security', 'billing', 'invite'];
