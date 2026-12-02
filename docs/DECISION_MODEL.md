# Mô hình quyết định (V2)

Phần 21–30 của đặc tả. Lõi chạy bằng quy tắc và thao tác tay; AI chỉ gợi ý, tắt vẫn đủ luồng.

## Thực thể

| Collection | Vai trò | Ghi chú |
|---|---|---|
| `requirements`, `requirementRevisions` | Yêu cầu có mã YC-n, tiêu chí kiểm, nguồn, phạm vi hiển thị | Sửa là bản mới; câu mơ hồ bị đánh dấu `needs_clarity` |
| `scopeBaselines` | Phạm vi r1, r2… do khách chốt | Một bản `active` mỗi dự án; bản nhập từ dữ liệu cũ có `unconfirmed` |
| `changeOffers` | Thay đổi với 1–4 phương án giá/hạn/đầu ra | Phần khách thấy đi qua `offerForClient`; giờ, chi phí, thiện chí không bao giờ vào DTO của khách |
| `decisionRecords` | QĐ-n: người chốt, lựa chọn, lý do, nguồn | Không sửa; đổi ý là bản mới `supersedes` |
| `decisionGrants` | Ai chốt chủ đề nào, uỷ quyền có hạn | Kiểm lại trong giao dịch ở mọi lệnh |
| `feedbackIssues`, `feedbackCommits`, `reviewSessions` | Gom góp ý, câu hỏi cần chốt, danh sách giao làm, biên bản | Ý kiến tham khảo không ràng buộc |
| `evidenceItems` | Ma trận sửa cho từng phiên bản | Khai (người làm) và xác nhận (người duyệt) tách nhau |
| `scenarioSnapshots` | Kịch bản khoảng thấp–cao | Chỉ nội bộ, có quyền `margin.read` |
| `releaseBundles`, `releaseReceipts`, `rightsDeclarations` | Gói bàn giao, biên nhận, quyền sử dụng | Điều kiện lưu cùng gói; tải luôn kiểm lại |
| `brandRules`, `ruleImpacts` | Tiêu chuẩn thương hiệu có nguồn và hiệu lực | Chỉ khách có quyền mới xác nhận |
| `campaigns`, `campaignCells`, `campaignComponents` | Ma trận kênh × khổ × ngôn ngữ | Mỗi ô là một sản phẩm riêng |
| `dependencyEdges` | Liên kết có kiểu giữa các mục | Kiểm tenant, dự án và quyền đọc ở cả hai đầu |
| `domainEvents`, `projections` | Nhật ký sự kiện và bản đọc | Ghi cùng giao dịch; dựng lại không gây tác dụng phụ |

## Lệnh chính và bất biến

1. **Chốt phương án** (`acceptOption`): một giao dịch kiểm hạn, bản phạm vi gốc, sức chứa, quyền chốt (khoản có phí cần người phụ trách thanh toán), rồi tạo phạm vi mới, change request, yêu cầu thanh toán nháp, việc, quyết định và sự kiện. Gửi lại cùng `opKey` trả cùng kết quả; hai người chốt cùng lúc thì một người nhận `CONFLICT`.
2. **Chốt vấn đề** (`decideIssue`): chỉ người được chỉ định (hoặc người có quyền duyệt khi chưa ai được chỉ định). Studio không chốt thay.
3. **Xác nhận bằng chứng** (`confirm`): người khai không tự xác nhận là đạt. Kiểm vài mốc video phải ghi mốc đã xem.
4. **Phát hành gói** (`publish`): điều kiện bắt buộc (luôn có duyệt đúng bản và thanh toán) phải đạt; `unknown` cũng chặn. Gói mới thay gói cũ bằng `superseded`, không xoá biên nhận.
5. **Dựng lại** (`replayCheck`): đọc nhật ký, dựng trong bộ nhớ, so với dữ liệu; không gửi thư, không tính tiền, không giao tệp.

## Ranh giới

- Khách và khách mời không bao giờ nhận cạnh, đếm, chi phí hay tên của mục nội bộ.
- Khách mời qua link chỉ thấy đúng một sản phẩm; mọi lớp quyết định trả `NOT_FOUND`.
- AI (khi bật) chỉ đọc nguồn người hỏi được đọc; không có tool; câu trả lời không dẫn nguồn thì bị bỏ.

Bằng chứng từng ID: [FEATURE_MATRIX.md](FEATURE_MATRIX.md) (tệp `tests/v2-*.test.ts`, `tests/e2e/decisions.spec.ts`).
