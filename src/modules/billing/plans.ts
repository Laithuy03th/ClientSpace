import type { Feature, PlanVersion } from '@/lib/schema';

const GB = 1024 ** 3, MB = 1024 ** 2;
type Fixture = Omit<PlanVersion, '_id' | 'createdAt' | 'updatedAt'>;
const SOLO: Feature[] = ['image_review', 'approval_evidence', 'branding', 'quotes', 'invoices', 'change_requests', 'compare', 'guest_links'];
const STUDIO: Feature[] = [...SOLO, 'video_review', 'templates', 'time_tracking', 'retainers', 'reports', 'multi_approver', 'white_label'];
const AGENCY: Feature[] = [...STUDIO, 'automation', 'api', 'webhooks', 'custom_roles', 'ai'];
/** Prices are labelled "giá thử nghiệm": they exist to exercise billing, not as an approved price list. */
export const PLAN_FIXTURES: Fixture[] = [
  { code: 'free', version: 1, name: 'Free', tagline: 'Làm quen với quy trình duyệt', audience: 'Khám phá sản phẩm', features: ['image_review', 'approval_evidence'], limits: { seats: 2, projects: 2, storageBytes: 200 * MB, activeRequests: 5, clients: 2 }, prices: [], trialDays: 0, priceLabel: '', status: 'active', order: 0 },
  { code: 'solo', version: 1, name: 'Solo', tagline: 'Cho freelancer có khách đều', audience: 'Freelancer', features: SOLO, limits: { seats: 2, projects: 12, storageBytes: 2 * GB, activeRequests: 30, clients: 20 }, prices: [{ months: 1, currency: 'VND', amountMinor: 149000 }, { months: 12, currency: 'VND', amountMinor: 1490000 }], trialDays: 14, priceLabel: 'Giá thử nghiệm', status: 'active', order: 1 },
  { code: 'studio', version: 1, name: 'Studio', tagline: 'Cho nhóm nhỏ làm việc với nhiều khách', audience: 'Studio 3–10 người', features: STUDIO, limits: { seats: 10, projects: 60, storageBytes: 8 * GB, activeRequests: 150, clients: 100 }, prices: [{ months: 1, currency: 'VND', amountMinor: 449000 }, { months: 12, currency: 'VND', amountMinor: 4490000 }], trialDays: 14, priceLabel: 'Giá thử nghiệm', status: 'active', order: 2 },
  { code: 'agency', version: 1, name: 'Agency', tagline: 'Cho quy trình nhiều cấp duyệt', audience: 'Agency', features: AGENCY, limits: { seats: 30, projects: 250, storageBytes: 20 * GB, activeRequests: 600, clients: 400 }, prices: [{ months: 1, currency: 'VND', amountMinor: 1190000 }, { months: 12, currency: 'VND', amountMinor: 11900000 }], trialDays: 0, priceLabel: 'Giá thử nghiệm', status: 'active', order: 3 },
];
export const FEATURE_LABEL: Record<Feature, string> = {
  image_review: 'Góp ý trên ảnh', video_review: 'Góp ý trên video', approval_evidence: 'Duyệt kèm biên bản', multi_approver: 'Nhiều người duyệt', change_requests: 'Phát sinh ngoài phạm vi', branding: 'Logo và màu cổng khách', white_label: 'Ẩn thương hiệu ClientSpace',
  quotes: 'Báo giá', invoices: 'Yêu cầu thanh toán và công nợ', templates: 'Mẫu dự án, mẫu brief', time_tracking: 'Theo dõi giờ làm', retainers: 'Retainer theo giờ/credit', reports: 'Báo cáo hiệu quả', automation: 'Tự động nhắc việc', api: 'API', webhooks: 'Webhook', custom_roles: 'Vai trò tuỳ chỉnh', compare: 'So sánh phiên bản', guest_links: 'Link góp ý cho khách mời', ai: 'Trợ lý AI (khi được cấu hình)',
};
export const LIMIT_LABEL = { seats: 'Thành viên nội bộ', projects: 'Dự án đang mở', storageBytes: 'Dung lượng', activeRequests: 'Yêu cầu đang xử lý', clients: 'Khách hàng' } as const;
export const PRICING_POLICY = { version: '2026-11', rules: [
  'Thành viên nội bộ đang hoạt động và lời mời nội bộ còn hiệu lực đều tính một chỗ. Người phía khách hàng và khách mời góp ý không tính chỗ.',
  'Dự án đã lưu trữ không tính vào hạn mức dự án.',
  'Dung lượng tính theo tệp gốc đã tải lên và lượt tải đang giữ chỗ. Ảnh xem trước do hệ thống tạo không tính cho bạn.',
  'Yêu cầu đang xử lý gồm: đã gửi, cần bổ sung, đã nhận và đang làm.',
  'Gia hạn là thủ công bằng chuyển khoản. ClientSpace không tự trừ tiền.',
] };
