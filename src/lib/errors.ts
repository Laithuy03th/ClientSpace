export type ErrorCode =
  | 'UNAUTHENTICATED' | 'FORBIDDEN' | 'NOT_FOUND' | 'VALIDATION_ERROR' | 'CONFLICT' | 'VERSION_SUPERSEDED'
  | 'QUOTA_EXCEEDED' | 'FEATURE_UNAVAILABLE' | 'PAYMENT_PENDING' | 'RATE_LIMITED' | 'PROVIDER_UNAVAILABLE'
  | 'REAUTH_REQUIRED' | 'INTERNAL';

const STATUS: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401, FORBIDDEN: 403, NOT_FOUND: 404, VALIDATION_ERROR: 422, CONFLICT: 409, VERSION_SUPERSEDED: 409,
  QUOTA_EXCEEDED: 402, FEATURE_UNAVAILABLE: 402, PAYMENT_PENDING: 402, RATE_LIMITED: 429, PROVIDER_UNAVAILABLE: 503,
  REAUTH_REQUIRED: 403, INTERNAL: 500,
};
const DEFAULT: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'Bạn cần đăng nhập để tiếp tục.',
  FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
  NOT_FOUND: 'Không tìm thấy nội dung, hoặc bạn không có quyền xem.',
  VALIDATION_ERROR: 'Thông tin chưa hợp lệ. Kiểm tra các ô được đánh dấu.',
  CONFLICT: 'Nội dung vừa được thay đổi ở nơi khác. Tải lại rồi thử tiếp.',
  VERSION_SUPERSEDED: 'Đã có phiên bản mới hơn. Hãy xem bản mới trước khi quyết định.',
  QUOTA_EXCEEDED: 'Đã dùng hết hạn mức của gói hiện tại.',
  FEATURE_UNAVAILABLE: 'Gói hiện tại chưa có tính năng này.',
  PAYMENT_PENDING: 'Cần hoàn tất thanh toán trước khi tiếp tục.',
  RATE_LIMITED: 'Bạn thao tác quá nhanh. Chờ một lát rồi thử lại.',
  PROVIDER_UNAVAILABLE: 'Dịch vụ lưu trữ hoặc gửi thư đang gián đoạn. Dữ liệu của bạn vẫn an toàn, hãy thử lại sau.',
  REAUTH_REQUIRED: 'Thao tác nhạy cảm cần xác minh lại danh tính.',
  INTERNAL: 'Có lỗi phía hệ thống. Thử lại, nếu vẫn gặp hãy gửi mã yêu cầu cho hỗ trợ.',
};
export class AppError extends Error {
  constructor(public code: ErrorCode, message?: string, public fields?: Record<string, string>) {
    super(message ?? DEFAULT[code]);
    this.name = 'AppError';
  }
  get status() { return STATUS[this.code]; }
}
export function fail(code: ErrorCode, message?: string, fields?: Record<string, string>): never { throw new AppError(code, message, fields); }
export const isDup = (e: unknown) => !!e && typeof e === 'object' && (e as { code?: number }).code === 11000;
