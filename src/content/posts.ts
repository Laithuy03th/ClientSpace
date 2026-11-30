export interface Post { slug: string; title: string; date: string; author: string; summary: string; body: [string, string][] }
/** Repository content: real authorship and dates, no invented customers or numbers. */
export const POSTS: Post[] = [
  { slug: 'vi-sao-mot-vong-sua-can-dinh-nghia', title: 'Vì sao một “vòng sửa” cần được định nghĩa', date: '2026-11-30', author: 'Nhóm ClientSpace', summary: 'Hai vòng sửa trong hợp đồng thường thành sáu lần nhắn tin. Đây là cách ClientSpace đếm, và lý do.', body: [['Vấn đề nằm ở chữ “vòng”', 'Studio hiểu một vòng là một lần khách gửi tất cả thay đổi. Khách hiểu một vòng là một lần mở máy. Không ai sai, chỉ là chưa ai định nghĩa.'], ['Cách chúng tôi đếm', 'Một vòng được tính khi một vòng duyệt kết thúc bằng “Cần sửa”. Vòng duyệt luôn gắn với một phiên bản. Trả lời, hỏi thêm, mở lại trang hay bấm nút hai lần không tạo thêm vòng.'], ['Khi hết vòng', 'Hệ thống cảnh báo cả hai bên nhưng không chặn khách xem lại những gì đã có. Nếu vẫn cần đổi, studio gửi một đề nghị phát sinh có chi phí và số ngày, và khách chấp thuận trước khi làm.']] },
];
export const CHANGELOG: { date: string; title: string; items: string[] }[] = [
  { date: '2026-11-30', title: 'Bản thử nghiệm đầu tiên', items: ['Góp ý trên ảnh và video theo phiên bản, góp ý nội bộ tách khỏi khách.', 'Vòng duyệt một hoặc nhiều người, biên bản duyệt, đếm vòng sửa, phát sinh.', 'Báo giá, yêu cầu thanh toán, đối soát chuyển khoản, khoá tệp gốc.', 'Giờ làm, retainer, báo cáo.', 'Demo riêng cho từng người xem.'] },
];
