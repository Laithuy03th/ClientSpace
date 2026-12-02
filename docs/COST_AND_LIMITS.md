# Chi phí và giới hạn

Ngày tra: 01/12/2026. Số liệu đọc qua kết quả tìm kiếm của trang chính thức; **xem lại trang gốc ngay trước khi deploy** vì hạn mức đổi thường xuyên. Đối chiếu bằng tài khoản thật: Cloudinary (spike và E2E đạt, gói Free, đã dùng 0,29/25 credit) và MongoDB Atlas dev. Các dịch vụ khác chưa.

| Dịch vụ | Hạn mức miễn phí đọc được | Ảnh hưởng | Nguồn |
|---|---|---|---|
| Render web service | 750 giờ/tháng mỗi workspace; ngủ sau 15 phút không có truy cập, thức dậy khoảng một phút; 512 MB RAM, 0,1 CPU | Lần mở đầu chậm. Không có ổ đĩa bền, không chạy nền | [render.com](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026) |
| MongoDB Atlas Free | 0,5 GB gồm cả index, 500 kết nối, 100 thao tác/giây, 10 GB vào và ra mỗi 7 ngày, sao lưu chỉ ở dạng preview riêng | Phải tự sao lưu. Vượt thao tác thì bị chậm | [mongodb.com](https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/) |
| Cloudinary Free | 25 credit/tháng (1 credit = 1.000 biến thể, hoặc 1 GB lưu, hoặc 1 GB băng thông); ảnh 10 MB, video 100 MB | Giới hạn ứng dụng đang đặt 10 MB ảnh, 50 MB video | [cloudinary.com](https://cloudinary.com/pricing/compare-plans) |
| GitLab CI | 400 phút compute/tháng | Pipeline chỉ chạy cho MR và nhánh chính | [docs.gitlab.com](https://docs.gitlab.com/ci/pipelines/compute_minutes/) |
| Gmail SMTP | Workspace: 2.000 thư/ngày, 100 người nhận mỗi thư qua SMTP. Gmail cá nhân: trang chính thức không nêu con số SMTP | Hợp để thử, không hợp để vận hành nhiều khách | [support.google.com](https://support.google.com/a/answer/166852) |
| Google OAuth | Không tính phí | Ngoài nhóm thử nghiệm cần Google duyệt màn hình đồng ý | — |
| Gỡ lời video | Tuỳ nhà cung cấp, hoặc miễn phí nếu tự chạy whisper.cpp; tắt mặc định | Có trần `TRANSCRIBE_MONTHLY_MINUTES` mỗi workspace | — |
| Anthropic API | Trả theo dùng, tắt mặc định | Có trần `AI_MONTHLY_CAP_CENTS` mỗi workspace, giữ chỗ theo mức tối đa trước mỗi lượt gọi. Đơn giá (USD mỗi triệu token vào/ra, 11/2026): claude-opus-5-5 4/20, claude-sonnet-5-5 2/10, claude-haiku-5-5 0,1/0,5; model lạ tính 10/50. Bật dự phòng khi model từ chối (`fallbacks: default`), lượt dự phòng không bao giờ tính thấp hơn model đã chọn. Gói Claude Pro không phải API credit | — |

## Mức dùng ứng dụng tự giới hạn

- `MEDIA_PROVIDER_BUDGET_BYTES` chặn tổng dung lượng giữ chỗ của mọi workspace.
- Số rendition cố định: thumb 480, preview 2000, video 720p khi khoá. Không nhận biến đổi từ query.
- Email: gom digest, giờ yên lặng, danh sách chặn, tối đa 5 lần thử.
- Sweep mỗi giờ một lần dù có bao nhiêu runner.

## Khi nào cần nâng

| Dấu hiệu | Ngưỡng hành động | Lựa chọn |
|---|---|---|
| Database | > 350 MB trong Atlas | Atlas Flex hoặc dedicated |
| Cloudinary | > 18 credit trước ngày 20 | Gói Plus, hoặc giảm thời hạn giữ |
| Khách trả tiền cần mở ngay | Một phút thức dậy là không chấp nhận được | Render trả phí |
| Build lỗi bộ nhớ trên host | Build thất bại | Build trong CI rồi deploy artifact |
| Cần khôi phục theo thời điểm | Mất một ngày dữ liệu là không chấp nhận được | Atlas có PITR |
| Email | > 70% hạn mức ngày, hoặc rơi vào thư rác | Dịch vụ gửi thư có tên miền riêng, SPF, DKIM, DMARC |

Không tự bật overage, không tự nâng gói. Số liệu nội bộ ở Cài đặt → Dung lượng và `/admin/providers`; credit của provider chỉ đọc từ dashboard của họ.

## Số đo thật trên máy dev (01/12/2026)

Intel Core Ultra 7 255H, 23 GB, Windows, Node 22.13, server production + MongoDB + trình duyệt trên một máy, dữ liệu seed. Không phải số của host thật.

- Đo lại 02/12/2026 (sau V2 và lớp hiệu ứng). Phản hồi server p50/p95: trang chủ studio 69/83 ms, dự án 46/56 ms, cổng khách 62/75 ms, phòng duyệt 60/73 ms, tìm kiếm 31/36 ms.
- Điện thoại giả lập (CPU chậm 4 lần, 1,6 Mbps, trễ 150 ms, cache lạnh): landing LCP 1,37 s (trước khi dùng ảnh WebP nhỏ: 2,5 s), CLS 0,028; cổng khách LCP 1,2 s; phòng duyệt LCP 0,95 s, CLS 0,068; trang chủ studio LCP 1,06 s. JavaScript 202–241 KB đã nén.
- Build: heap JavaScript 460 MB là đủ nếu bỏ bước kiểm kiểu (`BUILD_SKIP_TYPECHECK=1`); kiểm kiểu đầy đủ cần khoảng 615 MB. **Giới hạn heap không phải là giới hạn RAM**: tổng working set của các tiến trình build đo được tới 2,8 GB trên máy 16 nhân. Chưa biết host miễn phí có build nổi hay không.
