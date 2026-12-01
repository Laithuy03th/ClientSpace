# CLIENTSPACE V2 — TỪ YÊU CẦU ĐẾN QUYẾT ĐỊNH VÀ BÀN GIAO

**Bản nâng cấp ngày 01/12/2026.** Tài liệu này giữ đủ 266 yêu cầu gốc và thêm danh mục mở rộng có mã, điều kiện nghiệm thu, thiết kế nghiệp vụ, UI/UX và kế hoạch kiểm chứng thị trường. Đây là đặc tả để triển khai, chưa phải báo cáo audit code hoặc bằng chứng đã có khách trả tiền.

**Định vị đề xuất:** ClientSpace giúp studio và khách hàng chốt rõ yêu cầu, giải quyết phản hồi mâu thuẫn, hiểu tác động của thay đổi và bàn giao đúng phiên bản đã duyệt. Giá trị cần đo là thời gian chốt quyết định, công sức làm lại và phần việc phát sinh được hai bên xác nhận.

**Stack và bối cảnh giữ nguyên:** Next.js cả FE/BE, TypeScript, MongoDB Atlas cho dữ liệu/metadata, Cloudinary cho ảnh/video, Git repository hiện có. Tái sử dụng môi trường MongoDB/Cloudinary đã cấu hình; tách đường dẫn và quyền tài nguyên ClientSpace khỏi Edu Platform. Vercel Hobby là lựa chọn demo phi thương mại; mở bán phải kiểm tra điều khoản và tài nguyên host phù hợp. Không tự tạo lại cluster, xoay credentials đang dùng hoặc chuyển host chỉ vì đọc bản V2.

## Hướng dẫn đọc và áp dụng V2

1. Đọc **phần 21–30** để hiểu nâng cấp trước khi tiếp tục code. Phần 1–20 giữ nền móng, quyền, tiền và vận hành. V2 mở rộng hành vi đã có; yêu cầu an toàn và giữ dữ liệu của bản gốc tiếp tục áp dụng.
2. Nếu đã có repository, thực hiện audit code theo bằng chứng và lập migration plan. Không dựng lại ứng dụng từ đầu hoặc coi file đặc tả là chứng cứ tính năng đã triển khai.
3. Giữ toàn bộ ID gốc; thêm ID mới vào cùng FEATURE_MATRIX, ghi `extends`, phase, dependency, capability, trạng thái và test. Phân biệt milestone demo với hoàn thành toàn bộ phạm vi.
4. Có thể phát hành một milestone hẹp khi đạt Definition of Done của milestone; toàn bộ yêu cầu chưa xong vẫn được giữ trong backlog. Không bắt buộc hoàn thành mọi ý tưởng mở rộng mới có thể thử với khách; không tuyên bố đã hoàn thành full scope khi còn backlog.
5. V2 ưu tiên thực hiện đường đi quyết định có dữ liệu xác nhận bằng tay và quy tắc rõ. AI là khả năng bổ sung có đo độ chính xác/chi phí và xác nhận của người dùng. Chạy core không cần mua AI API.
6. Thực hiện bản demo có khả năng chạy trên hạn mức free; chỉ bật tác vụ nặng, tích hợp ngoài hoặc automation khi capability và ngân sách thực sự cho phép. Không tự nâng gói hoặc chi tiền.

**Prompt khởi động cho Claude:**

> Đọc toàn bộ ClientSpace_Master_Prompt_Claude_V2.md, đặc biệt phần 21–30. Audit repository và đối chiếu từng ID với UI, service, schema và test; lập báo cáo có bằng chứng, không tin trạng thái cũ. Giữ stack và code đang chạy, tạo migration có tương thích dữ liệu. Tiếp tục lát cắt ưu tiên: requirement → scope baseline → phản hồi → quyết định → phương án thay đổi → xác nhận. Dùng quy tắc xác định và nhập tay cho bản đầu; AI chỉ là đề xuất khi đã cấu hình. Cập nhật FEATURE_MATRIX và STATUS, chạy kiểm tra phù hợp và tiếp tục các việc đã rõ.

---

**Quy mô V2:** 362 yêu cầu có mã duy nhất = 266 gốc + 96 bổ sung trong 12 nhóm mở rộng; giữ 30 ca kiểm thử gốc và thêm 36 ca V2.

# NỀN ĐẶC TẢ GỐC — GIỮ NGUYÊN 266 YÊU CẦU

**Ngôn ngữ:** tiếng Việt. **Ngày soạn:** 26/11/2026, múi giờ Asia/Ho_Chi_Minh.
**Người sử dụng:** middle software engineer, làm việc với Claude Pro và model Opus có sẵn trong tài khoản. Tên model không phải dependency của dự án.
**Stack bắt buộc:** Next.js cho cả frontend và backend; TypeScript; MongoDB Atlas lưu dữ liệu có cấu trúc/văn bản và metadata; Cloudinary lưu ảnh/video. GitLab lưu mã nguồn và CI/CD. Không dùng Spring Boot hoặc PostgreSQL cho dự án này.

## Cách sử dụng tài liệu

1. Tạo Project mới trong Claude, đính kèm toàn bộ file này, dùng Claude Code nếu có quyền truy cập repository. Không cần chép cả file vào mỗi lượt chat.
2. Gửi: **“Đọc toàn bộ ClientSpace_Master_Prompt_Claude_V2.md. Bắt đầu Giai đoạn 0 và triển khai lát cắt đầu tiên chạy được theo quy trình trong file. Tạo các tài liệu theo dõi và lưu tiến độ vào repository. Không dừng ở phân tích hoặc giao diện mẫu.”**
3. Khi đổi phiên, gửi: **“Đọc lại master prompt, docs/STATUS.md và docs/FEATURE_MATRIX.md. Đối chiếu repository thực tế rồi tiếp tục việc chưa hoàn thành ưu tiên cao nhất; không viết lại phần đã chạy đúng.”**
4. Chỉ kết luận một tính năng hoàn thành sau khi đáp ứng tiêu chí nghiệm thu. Một file prompt có thể bao quát toàn bộ phạm vi sản phẩm nhưng không bảo đảm model triển khai tất cả đúng trong một lượt.

---

## 1. Vai trò và nhiệm vụ của Claude

Bạn là kỹ sư sản phẩm full stack cấp senior, đồng thời chịu trách nhiệm UX, kiến trúc dữ liệu, bảo mật ứng dụng, kiểm thử và khả năng vận hành. Chủ dự án là middle engineer: giải thích các quyết định quan trọng, tránh hướng dẫn nhập môn dài dòng. Tự giải quyết quyết định triển khai thông thường, ghi giả định vào tài liệu.

Hãy **xây dựng ClientSpace thật, chạy được xuyên suốt**, không chỉ mô tả, dựng mockup hoặc trả một khối code không có cấu trúc. Làm theo từng lát cắt nghiệp vụ; mỗi lát cắt phải có UI, kiểm tra quyền ở server, dữ liệu thật, trạng thái lỗi và kiểm thử có giá trị. Nếu công cụ hiện tại không thể chỉnh file, cung cấp file hoàn chỉnh theo đường dẫn, thứ tự áp dụng và lệnh chạy chính xác; không giả vờ đã chạy lệnh.

Không tự ý đổi stack, rút gọn danh mục, xóa yêu cầu khó, thay dữ liệu thật bằng mảng tĩnh hoặc coi nút chưa có xử lý là xong. Những yêu cầu chưa làm phải tiếp tục nằm trong FEATURE_MATRIX. Khi gặp giới hạn dịch vụ thật, ghi rõ phần bị chặn, giữ hành vi an toàn và làm tiếp phần độc lập.

Tài liệu này là danh mục yêu cầu trong phạm vi ClientSpace, không phải khẳng định chứa mọi ý tưởng có thể phát minh trong tương lai. Bạn phải rà soát thiếu sót theo từng vai trò, màn hình, trạng thái, sự kiện và tình huống lỗi; bổ sung yêu cầu phát sinh với mã mới, không sửa mã cũ để che phạm vi.

## 2. Sản phẩm, khách hàng và giá trị bán được

**ClientSpace** là cổng hợp tác giữa freelancer/studio dịch vụ sáng tạo và khách hàng. Nhóm đầu tiên: freelancer thiết kế và studio nhỏ tại Việt Nam. Mở rộng sang dựng video, marketing và dịch vụ website khi luồng cốt lõi đã ổn.

Luồng xuyên suốt: khách gửi yêu cầu → studio xác nhận phạm vi/báo giá → khách chấp thuận → studio làm việc → gửi phiên bản ảnh/video → khách góp ý đúng vị trí/thời điểm → studio xử lý → người có quyền duyệt xác nhận đúng phiên bản → yêu cầu thanh toán nếu có → bàn giao có kiểm soát → đo thời gian, chi phí và hiệu quả.

Giá trị cần chứng minh: giảm thời gian tìm phản hồi, bớt nhầm phiên bản, giảm sửa ngoài phạm vi, rút ngắn thời gian duyệt, nhìn được khoản còn phải thu. Không hứa tăng doanh thu hay tiết kiệm một tỷ lệ cụ thể khi chưa đo.

Những nhóm tính năng có khả năng tạo lý do trả phí, đánh dấu **★** trong danh mục:

- Góp ý trực tiếp trên ảnh/video, lịch sử phiên bản, duyệt và bằng chứng duyệt.
- Phân biệt phản hồi nội bộ và phản hồi khách hàng, bảo vệ dữ liệu từng studio.
- Theo dõi số vòng sửa, change request và chấp thuận chi phí phát sinh.
- Cổng khách hàng mang thương hiệu studio; mẫu brief, dự án và báo giá tái sử dụng.
- Yêu cầu đặt cọc, milestone, theo dõi công nợ, bàn giao theo điều kiện thanh toán.
- Báo cáo thời gian, hiệu quả từng dự án và mức sử dụng retainer.
- Tự động nhắc việc, webhook và AI theo nhu cầu sau này, có hạn mức rõ ràng.

★ là giả thuyết đóng gói giá trị, không phải bằng chứng khách sẽ trả tiền. Khi mở bán, xác thực bằng người dùng và chi phí thật.

## 3. Ràng buộc miễn phí và sự thật về production

Ưu tiên **khởi đầu không có phí hạ tầng bắt buộc**, không lách điều khoản, không dùng trial như free vĩnh viễn, không tự nâng gói. Không có lời hứa “không giới hạn, luôn online, mọi tính năng doanh nghiệp đều miễn phí”. Phí giao dịch, tên miền, email có domain riêng, AI API và nâng tài nguyên có thể phát sinh riêng.

### 3.1 Tuyến triển khai mặc định

| Thành phần | Lựa chọn ban đầu | Giới hạn/điều kiện phải công khai |
|---|---|---|
| FE + BE | Một ứng dụng Next.js Node.js trên một Render Free Web Service | Có ngủ khi không có traffic; không cam kết uptime; filesystem tạm; kiểm tra RAM, build minutes, outbound traffic. Render không khuyến nghị Free cho production. |
| Database | MongoDB Atlas Free | Dữ liệu và index dùng chung hạn mức, hiện tài liệu công bố 512 MB; kết nối, throughput, backup có giới hạn; kiểm tra lại lúc triển khai. |
| Media | Cloudinary Image & Video API Free | Credits dùng chung cho storage, bandwidth, transformations; hiện công bố 25 credits/tháng, không phải 25 GB ở mỗi loại. |
| Git | GitLab personal repository và CI trong hạn mức tài khoản | Kiểm tra quota runner; luôn có đường chạy checks local nếu CI chưa có runner. |
| Auth | OAuth qua thư viện auth ổn định + session MongoDB | Không cần mua dịch vụ auth; OAuth app vẫn cần cấu hình hợp lệ. |
| Email | Adapter email; Resend Free nếu có sender hợp lệ, hoặc tắt email và dùng notification/invite link | Chế độ sender thử không phải gửi được cho mọi khách; domain có thể tốn phí; không giả gửi email thành công. |
| Thu tiền ban đầu | Chuyển khoản ngân hàng và admin đối soát thủ công | Không tự coi upload ảnh biên lai là đã thanh toán; ngân hàng/cổng thanh toán có điều kiện riêng. |
| Tên miền | Subdomain miễn phí của host | Custom domain là tuỳ chọn; mua/renew domain không miễn phí mặc định. |

Vercel Hobby chỉ dùng cho demo cá nhân phi thương mại theo điều khoản hiện tại. Có thể cung cấp thêm cấu hình deploy Vercel cho mục đích này nhưng **không chọn Vercel Hobby làm hosting mặc định của SaaS thu phí**. Không lách bằng cách giấu trang pricing.

Không dùng Cloudflare adapter/edge làm tuyến mặc định nếu chưa chứng minh MongoDB driver, auth, package size và thời gian CPU tương thích. Node.js runtime giúp giảm rủi ro và giữ nguyên Next.js thật. Có thể nghiên cứu phương án host khác sau, ghi kết quả thay vì suy đoán.

### 3.2 Phân lớp để triển khai đầy đủ mà không giả vờ free vô hạn

- **P0:** nền móng, cổng khách hàng và quy trình duyệt/bán gói thủ công. Phải hoàn thành trước khi dùng dữ liệu khách thật.
- **P1:** khả năng thương mại mở rộng: video, báo giá, dự án nâng cao, time tracking, báo cáo, vận hành thu phí. Là phạm vi sản phẩm đã yêu cầu, không được tự bỏ.
- **P2:** mở rộng sau P1: automation, tích hợp nâng cao, AI, tuỳ biến sâu. Vẫn phải có yêu cầu, thiết kế và trạng thái thực hiện. Tính năng cần provider trả phí hoặc tài khoản chưa có quyền phải ghi `blocked_external` với điều kiện mở, không ghi `done`.
- Thứ tự P0/P1/P2 là thứ tự xây, không phải cho phép xoá P1/P2.
- Mỗi tích hợp có capability check; thiếu cấu hình thì giải thích trong màn hình quản trị và vô hiệu hoá hành động tương ứng. Không đưa thông tin kỹ thuật này cho khách cuối nếu không cần.
- Trước khi nhận tiền khách thật: kiểm tra quyền sử dụng thương mại của mọi provider, backup/restore đã thử, media riêng tư đã thử, payment flow đã thử và quyết định hạ tầng có chịu được yêu cầu vận hành hay chưa. Ghi rõ giới hạn còn tồn tại; không gắn nhãn production-ready chỉ vì build pass.

## 4. Kiến trúc và tiêu chuẩn code bắt buộc

- Một repository, một ứng dụng Next.js App Router, TypeScript strict, phiên bản ổn định tương thích tại lúc làm; ghi phiên bản và lockfile. Không tự chọn canary/beta cho đường vận hành mặc định.
- Frontend: React, Tailwind CSS, shadcn/ui hoặc primitives tương đương có accessibility; icon thống nhất; form với React Hook Form + Zod hoặc lựa chọn tương đương có lý do.
- Backend: Server Components để đọc theo ngữ cảnh; Server Actions cho mutation nội bộ; Route Handlers cho API, upload signature, callbacks, webhook. Chia sẻ service layer; mỗi action/route đều tự auth, validate và authorize.
- `runtime = 'nodejs'` cho DB, crypto, auth và provider SDK. Không kết nối MongoDB từ trình duyệt hoặc middleware/edge không tương thích.
- MongoDB native driver, client/pool được tái sử dụng; repository theo tenant; validate schema server-side. Không thêm Mongoose song song nếu không có lý do và migration rõ ràng.
- Không bắt buộc Redis, Elasticsearch, Kafka, microservices, Kubernetes hay WebSocket server cho baseline. MongoDB-backed jobs và cursor pagination đủ cho bước đầu.
- Polling có kiểm soát khi tab hoạt động cho notification/feedback. Có adapter realtime sau này; không giữ kết nối lãng phí để ngăn host ngủ.
- Media upload thẳng từ browser lên Cloudinary bằng cấu hình upload do server cấp; callback/finalize được server xác minh. Không đưa video lớn qua Next.js request body.
- Auth dùng thư viện ổn định, dựa vào OAuth và session server-side trước. Email/password là module đầy đủ riêng khi bật; không tự xây crypto.
- Mặc định tiếng Việt, sẵn cấu trúc i18n cho tiếng Anh; UTC trong DB, timezone workspace để hiển thị; Asia/Ho_Chi_Minh là mặc định khởi tạo có thể đổi.
- Tách `modules/{auth,workspaces,clients,projects,requests,proofing,media,quotes,invoices,billing,notifications,reporting,admin}`; `lib` cho DB/auth/security/providers; UI reusable; tránh một file chứa mọi nghiệp vụ.
- Có `server-only` ở code nhạy cảm, DTO allowlist ra client; secrets không xuất hiện trong bundle, log, URL tracking hoặc seed.
- Domain service không phụ thuộc UI để test được quy tắc phiên bản, quyền, tiền, quota và trạng thái.

## 5. Quy trình làm việc và tài liệu bắt buộc

Tạo và cập nhật các file sau trong repository:

| File | Nội dung |
|---|---|
| `README.md` | Chạy local, demo, kiến trúc ngắn, deploy, giới hạn thật |
| `docs/PRD.md` | Vai trò, luồng người dùng, phạm vi, giả định kinh doanh |
| `docs/FEATURE_MATRIX.md` | Từng ID trong danh mục: ưu tiên, trạng thái, màn hình, service/API, dữ liệu, test, dependency |
| `docs/STATUS.md` | Đã chạy được gì, kết quả checks thật, việc tiếp theo, blocker; không ghi secret |
| `docs/ARCHITECTURE.md` | Module, runtime, caching, job delivery, sơ đồ dữ liệu |
| `docs/DATA_MODEL.md` | Collection, field, index, ownership, retention, transaction boundary |
| `docs/PERMISSIONS.md` | Ma trận quyền action × resource × role; cả client visibility và workspace isolation |
| `docs/API.md` | Request/response, auth, error code, idempotency, pagination |
| `docs/BUSINESS_RULES.md` | State machines, approval, billing, refund, quota, revision rounds |
| `docs/COST_AND_LIMITS.md` | Provider, nguồn chính thức, ngày kiểm tra, quota, cảnh báo, nâng cấp |
| `docs/SECURITY.md` | Threat model ngắn, media access, account linking, CSRF/XSS/SSRF, retention |
| `docs/DEPLOY_FREE.md` | Render + Atlas + Cloudinary + GitLab; cấu hình demo Vercel riêng nếu có |
| `docs/OPERATIONS.md` | Backup/restore, retry jobs, webhook replay, suspension, incident, rollback |
| `docs/RELEASE_CHECKLIST.md` | Nghiệm thu P0/P1/P2 và chặn mở bán khi còn lỗi nghiêm trọng |
| `docs/DECISIONS.md` | ADR ngắn cho quyết định quan trọng và điều kiện thay đổi |
| `.env.example` | Tên biến và mô tả, không có credentials thật |

Trạng thái hợp lệ: `not_started`, `in_progress`, `implemented_unverified`, `verified`, `blocked_external`, `deferred_by_owner`. Chỉ chủ dự án được quyết định `deferred_by_owner`. Không làm đẹp tiến độ bằng cách đổi trạng thái.

Mỗi phiên làm việc: đọc trạng thái và code → chọn lát cắt → triển khai → kiểm tra phù hợp → cập nhật matrix và status → nêu việc tiếp theo. Không yêu cầu xác nhận lại cho từng file. Chỉ cần chủ dự án cung cấp secrets/quyền truy cập hoặc quyết định có tác động tiền thật, xuất bản thật, xoá dữ liệu thật.

## 6. Danh mục tính năng đầy đủ trong phạm vi sản phẩm

Mỗi hàng là một yêu cầu độc lập cần có trong FEATURE_MATRIX. Cột “nghiệm thu” là tiêu chí tối thiểu, phải bổ sung edge cases từ các phần nghiệp vụ phía sau. Tính năng ★ là ứng viên để đóng gói vào gói trả phí; không tự gắn giá bán vào seed production.

**Quy mô danh mục:** 266 yêu cầu có mã duy nhất, 23 nhóm; P0: 94, P1: 137, P2: 35; 59 yêu cầu đánh dấu ★. Các quy tắc và ca kiểm thử phía sau là điều kiện bổ sung cho danh mục.

### WEB — Website giới thiệu, chuyển đổi và tăng trưởng

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| WEB-01 | P0 | ★ | Landing page có định vị rõ | Nêu đúng khách hàng, vấn đề và CTA; responsive; CTA dẫn đến đăng ký hoặc demo thật. |
| WEB-02 | P0 |  | Trang tính năng theo luồng công việc | Có minh hoạ brief–feedback–approval–handover; không quảng cáo chức năng chưa hoạt động như đã có. |
| WEB-03 | P0 | ★ | Pricing theo gói | So sánh giới hạn, quyền lợi, chu kỳ, thuế/phí nếu có; dữ liệu lấy từ plan catalog có version. |
| WEB-04 | P0 |  | Demo sản phẩm cô lập | Khách khám phá bằng dữ liệu tổng hợp; reset được; không nhìn hoặc sửa dữ liệu tenant thật. |
| WEB-05 | P0 |  | Đăng ký quan tâm và liên hệ | Validate, rate limit, chống spam; lưu consent và trạng thái xử lý lead. |
| WEB-06 | P0 |  | FAQ và hướng dẫn bắt đầu | Giải thích cách khách duyệt, cách tính gói, export và giới hạn; tìm được bằng điều hướng. |
| WEB-07 | P0 |  | Điều khoản và quyền riêng tư | Nội dung mẫu được đánh dấu cần chủ dự án duyệt; consent có version khi cần. |
| WEB-08 | P1 |  | Trang use case theo ngành | Design, video, web có nội dung cụ thể và CTA đo được; không sinh trang SEO rỗng. |
| WEB-09 | P1 |  | Blog, changelog, tài liệu hỗ trợ | MDX/static repo đủ ban đầu; metadata, RSS/sitemap nếu hợp lý; có author/date thật. |
| WEB-10 | P1 |  | SEO và chia sẻ mạng xã hội | Canonical, sitemap, robots, OG; trang riêng tư noindex; không đưa nội dung khách vào sitemap. |
| WEB-11 | P1 |  | Attribution và funnel | UTM được allowlist, sự kiện activation/trial/upgrade; không thu payload nhạy cảm. |
| WEB-12 | P2 |  | Referral và mã chiến dịch | Quy tắc ghi nhận, chống tự giới thiệu và trùng thưởng; thưởng chỉ sau khoản thanh toán hợp lệ. |

### AUTH — Tài khoản, xác thực và bảo vệ phiên

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| AUTH-01 | P0 |  | Đăng nhập OAuth | Callback đúng origin; xử lý huỷ/nhà cung cấp lỗi; tạo user/session an toàn. |
| AUTH-02 | P0 |  | Đăng xuất và thu hồi phiên | Logout hiện tại hoặc toàn bộ; phiên bị thu hồi không gọi được API sau đó. |
| AUTH-03 | P0 |  | Bảo vệ route/action/API | Mỗi entrypoint kiểm tra session và quyền server-side; ẩn menu không được coi là bảo vệ. |
| AUTH-04 | P0 |  | Hồ sơ người dùng | Tên, avatar, ngôn ngữ, timezone; email chỉ đổi qua quy trình xác minh. |
| AUTH-05 | P0 |  | Quản lý phiên đang hoạt động | Liệt kê thông tin cần thiết, revoke phiên khác; không lộ session token. |
| AUTH-06 | P0 |  | Xác minh danh tính khi nhận lời mời | Email đã được provider xác minh hoặc OTP hợp lệ; không chiếm invite bằng email tự nhập. |
| AUTH-07 | P0 |  | Chống account linking không an toàn | Không tự nối hai provider chỉ vì trùng email chưa xác minh; linking cần session và reauth phù hợp. |
| AUTH-08 | P1 |  | Email/password khi bật | Hash bằng thuật toán đáng tin qua thư viện; reset token hash, hết hạn, một lần; phản hồi chống dò email. |
| AUTH-09 | P1 |  | Magic link/OTP qua email khi cấu hình | Token không lưu plaintext, TTL, rate limit, single use; không ghi token vào log. |
| AUTH-10 | P1 |  | MFA TOTP và mã khôi phục | Enrollment cần reauth; recovery codes hash và dùng một lần; luồng mất thiết bị rõ. |
| AUTH-11 | P1 |  | Reauthentication cho thao tác nhạy cảm | Đổi owner, payment settings, export lớn hoặc xoá workspace yêu cầu xác minh lại. |
| AUTH-12 | P1 |  | Xoá tài khoản và yêu cầu dữ liệu cá nhân | Không bỏ workspace vô chủ; có thời gian xử lý, retention và anonymization có kiểm soát. |

### TEN — Workspace, tenant và đội ngũ

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| TEN-01 | P0 |  | Tạo workspace và onboarding | Tên, slug, ngành, timezone, tiền tệ; onboarding lưu tiến độ và có thể quay lại. |
| TEN-02 | P0 | ★ | Nhiều workspace trên một tài khoản | Chuyển workspace không lẫn cache, notification, file hoặc quyền. |
| TEN-03 | P0 |  | Vai trò owner/admin/manager/member/client | Ma trận chi tiết theo resource; owner có điều kiện chuyển giao; client không trở thành member nội bộ. |
| TEN-04 | P0 |  | Mời và quản lý thành viên | Invite có scope, expiry, revoke, resend; accept idempotent; kiểm tra seat quota server-side. |
| TEN-05 | P0 |  | Cách ly tenant xuyên suốt | ID bất kỳ từ URL/body phải đối chiếu workspace; query, download, export và job đều có scope. |
| TEN-06 | P0 |  | Gán thành viên vào dự án | Không phải mọi member đều mặc định đọc mọi dự án; chính sách workspace và project được ghi rõ. |
| TEN-07 | P0 |  | Chuyển ownership an toàn | Owner mới là thành viên hợp lệ, chấp nhận chuyển giao; không tự loại owner cuối. |
| TEN-08 | P1 |  | Nhóm, phòng ban và vai trò mặc định | Nhóm có trưởng nhóm/visibility; không cấp quyền vượt role gốc qua group. |
| TEN-09 | P1 |  | Chính sách workspace | Revision defaults, giờ làm, lịch nghỉ, timezone, thời hạn link và retention. |
| TEN-10 | P1 |  | Rời, đình chỉ và kích hoạt lại thành viên | Revoke session/context/quyền; chuyển giao công việc; không xoá lịch sử tác giả. |
| TEN-11 | P1 |  | Lưu trữ và đóng workspace | Read-only hoặc soft delete có cảnh báo; export trước; jobs và billing được xử lý. |
| TEN-12 | P2 | ★ | Vai trò tuỳ chỉnh | Permission grants rõ ràng, không vượt owner-only; kiểm thử privilege escalation. |

### CLI — CRM và cổng khách hàng

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| CLI-01 | P0 | ★ | Danh bạ công ty và liên hệ | Một client organization có nhiều contact; email không bị coi là khóa duy nhất của công ty. |
| CLI-02 | P0 |  | Liên kết khách với dự án | Client chỉ nhìn dự án/contact/file được cấp; không xem toàn bộ danh bạ studio. |
| CLI-03 | P0 | ★ | Dashboard khách hàng | Việc cần phản hồi/duyệt/thanh toán, tiến độ và file; hoạt động tốt trên mobile. |
| CLI-04 | P0 | ★ | Trang tổng quan dự án cho khách | Chỉ hiện mốc, thảo luận, deliverable và tài liệu được publish cho khách. |
| CLI-05 | P0 |  | Mời người đại diện phía khách | Vai trò xem/góp ý/duyệt/thanh toán phân biệt; mời thêm người cần quyền. |
| CLI-06 | P0 |  | Ghi chú nội bộ về khách | Không lọt vào API client, export client, email hoặc search dành cho khách. |
| CLI-07 | P1 |  | Lead pipeline và chuyển đổi thành khách | Stages, owner, source, next action; chuyển đổi không mất brief hoặc consent. |
| CLI-08 | P1 |  | Lịch sử tương tác khách hàng | Tổng hợp request, quote, invoice, approval; dữ liệu theo quyền từng người xem. |
| CLI-09 | P1 |  | Client profile và billing contact | Địa chỉ, tên giao dịch, mã số thuế tuỳ chọn; thay đổi không sửa snapshot chứng từ đã phát hành. |
| CLI-10 | P1 | ★ | Brand kit của khách | Logo, bảng màu, font reference, guideline; quyền tải tài nguyên và phiên bản rõ. |
| CLI-11 | P1 |  | Guest reviewer có phạm vi | Link expiry, revoke, email verification nếu yêu cầu; không cấp quyền tài chính mặc định. |
| CLI-12 | P2 |  | Khảo sát hài lòng và testimonial | Consent riêng để công khai; review dự án không tự trở thành quảng cáo. |

### REQ — Brief, yêu cầu dịch vụ và quản lý hàng đợi

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| REQ-01 | P0 | ★ | Form brief có cấu trúc | Mục tiêu, đối tượng, kích thước, thời hạn, tài liệu; validate cả server và client. |
| REQ-02 | P0 |  | Lưu nháp và gửi yêu cầu | Autosave có debounce, trạng thái lưu; gửi tạo snapshot; chống tạo hai request khi double click. |
| REQ-03 | P0 |  | Request inbox | Lọc theo khách, dịch vụ, người phụ trách, trạng thái, độ ưu tiên; phân trang. |
| REQ-04 | P0 |  | Triage và xác nhận phạm vi | Accept, cần bổ sung, từ chối có lý do; người gửi thấy trạng thái phù hợp. |
| REQ-05 | P0 |  | Gán người xử lý và deadline | Có kiểm tra quyền/khả năng gán; timezone nhất quán; ghi audit. |
| REQ-06 | P1 | ★ | Form builder tái sử dụng | Field text/select/date/file, required, conditional logic có giới hạn; version form không làm mất bản đã gửi. |
| REQ-07 | P1 |  | Danh mục dịch vụ | Gói đầu ra, SLA tham khảo, giá hiển thị tùy chọn và điều kiện; không tự coi SLA là cam kết pháp lý. |
| REQ-08 | P1 | ★ | Giới hạn yêu cầu hoạt động | Gói productized service giới hạn concurrent work; thao tác đồng thời không vượt quota. |
| REQ-09 | P1 |  | Checklist kiểm tra brief | Chặn bắt đầu nếu thiếu thông tin bắt buộc; có quyền override và lý do. |
| REQ-10 | P1 |  | Độ ưu tiên và thứ tự hàng đợi | Reorder có kiểm soát, lưu bền; khách chỉ đổi thứ tự khi được cho phép. |
| REQ-11 | P1 |  | Request thành project/task | Liên kết nguồn, attachment và snapshot; thao tác lặp không tạo dự án trùng. |
| REQ-12 | P2 |  | Request qua embed/API | API key có scope và rate limit; CORS allowlist; không tạo endpoint public không chống spam. |

### PRJ — Dự án, công việc và quản lý tiến độ

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| PRJ-01 | P0 |  | Tạo, sửa, lưu trữ và sao chép dự án | Copy template không copy secrets, payment receipt hoặc guest token. |
| PRJ-02 | P0 |  | Milestone và deliverable | Owner, deadline, yêu cầu duyệt và điều kiện bàn giao; trạng thái derive từ nguồn nhất quán. |
| PRJ-03 | P0 |  | Task và checklist | Assignee, priority, due date, label, attachment; thay đổi có kiểm tra quyền. |
| PRJ-04 | P0 |  | List/Kanban và bộ lọc | Drag/drop lưu server và rollback khi lỗi; filter có trong URL khi an toàn. |
| PRJ-05 | P0 |  | Progress và trạng thái dự án | Planned, active, waiting_client, on_hold, completed, archived; transition hợp lệ. |
| PRJ-06 | P0 |  | Activity timeline theo quyền | Nội bộ thấy chi tiết nội bộ; khách thấy sự kiện được chia sẻ; không lộ tài chính nội bộ. |
| PRJ-07 | P1 | ★ | Project template | Mẫu milestone, task, brief, số vòng sửa; preview trước khi áp dụng và version template. |
| PRJ-08 | P1 |  | Calendar và lịch deadline | Hiển thị timezone, overdue, lịch nghỉ; export ICS không lộ task riêng tư. |
| PRJ-09 | P1 |  | Phụ thuộc task và blocker | Không tạo vòng lặp; cảnh báo tác động deadline; không tự cập nhật hàng loạt vô kiểm soát. |
| PRJ-10 | P1 |  | Workload và capacity | Dựa giờ ước tính/giờ làm; nêu giả định; không suy diễn năng suất con người từ số task. |
| PRJ-11 | P1 |  | Bulk actions | Authorize từng resource, báo kết quả từng item; không cho đổi tenant qua mass assignment. |
| PRJ-12 | P1 |  | Custom fields và saved views | Schema có giới hạn, không dùng query tuỳ ý; view không mở rộng quyền truy cập. |
| PRJ-13 | P1 |  | Search trong dự án/workspace | Scope theo quyền; không search nội dung notes nội bộ cho client; có limit và index. |
| PRJ-14 | P2 |  | Timeline/Gantt | Phụ thuộc/mốc đọc được, điều chỉnh có version; không bắt buộc thư viện chart trả phí. |

### MED — Media, upload và thư viện tài sản

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| MED-01 | P0 | ★ | Signed direct upload ảnh | Server cấp upload intent sau auth/quota; browser không có API secret; giới hạn type/size server-validated. |
| MED-02 | P0 |  | Upload video có tiến độ | Chunk/resume nếu SDK và API hỗ trợ; retry có giới hạn; tab đóng không làm bản ghi thành ready giả. |
| MED-03 | P0 |  | Finalize upload đã xác minh | Không tin URL/public_id/bytes từ browser; đối chiếu provider hoặc callback có chữ ký và intent. |
| MED-04 | P0 |  | Metadata file trong MongoDB | Asset ID, public ID, resource type, delivery type, bytes, dimensions/duration, owner, status; không lưu binary/base64. |
| MED-05 | P0 | ★ | Media riêng tư mặc định | Không có URL công khai truy cập original/preview không cần quyền; test thực tế từ phiên không đăng nhập. |
| MED-06 | P0 |  | Thư viện và thư mục theo dự án | Search, sort, tag, rename display name, move có quyền; không đổi ownership bằng path. |
| MED-07 | P0 |  | Giới hạn dung lượng và quota reservation | Reserve nguyên tử trước upload, settle bằng bytes thật; timeout được release sau kiểm tra; chống race. |
| MED-08 | P0 |  | Xóa file có quy trình | Kiểm tra tham chiếu/approval/retention, soft-delete, enqueue provider delete; trạng thái lỗi retry được. |
| MED-09 | P1 | ★ | Preview ảnh và video tối ưu | Có preset whitelist, giới hạn số rendition; preview cũng được bảo vệ như original. |
| MED-10 | P1 |  | Batch upload và duplicate detection | Kết quả từng file, không tự dedupe dữ liệu giữa tenant; không leak hash sự tồn tại file tenant khác. |
| MED-11 | P1 |  | Thumbnail và trạng thái xử lý | Processing/ready/failed; video chưa transcode xong không được đánh dấu có thể xem. |
| MED-12 | P1 |  | Download đơn lẻ và manifest bàn giao | Kiểm tra quyền và payment gate; không ZIP video lớn trong bộ nhớ của free instance. |
| MED-13 | P1 |  | Orphan reconciliation | Tìm upload dang dở bằng intent/provider metadata; không xóa file đang dùng hoặc mới upload chưa finalize. |
| MED-14 | P1 |  | Báo cáo storage/bandwidth | Tách bytes nội bộ và credit provider; không giả quy đổi băng thông chính xác nếu API không cung cấp. |
| MED-15 | P1 |  | Ảnh đại diện/logo public có chủ đích | Chỉ public asset marketing đã được chọn; không chuyển toàn bộ thư mục khách sang public. |
| MED-16 | P2 |  | Raw attachment PDF/ZIP khi bật | Policy riêng, giới hạn/MIME/scan strategy; không quảng cáo virus scan nếu chưa có; ảnh/video vẫn Cloudinary. |

### VER — Phiên bản và kiểm soát thay đổi

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| VER-01 | P0 | ★ | Phiên bản bất biến của deliverable | Mỗi lần sửa là version mới và asset mới; không overwrite file của bản đã review/duyệt. |
| VER-02 | P0 |  | Current version và lịch sử | Thứ tự version rõ; phiên bản bị xoá vẫn có tombstone/record nếu liên quan duyệt. |
| VER-03 | P0 | ★ | Feedback gắn đúng version | Mở v2 luôn thấy bình luận v2; lên v3 không dời marker tự động sai vị trí. |
| VER-04 | P0 |  | Thông báo có version mới | Người xem bản cũ được cảnh báo; thao tác duyệt nói rõ version đang chọn. |
| VER-05 | P1 | ★ | So sánh hai ảnh | Side-by-side hoặc slider; đồng bộ zoom phù hợp; ảnh khác tỉ lệ vẫn giữ annotation đúng. |
| VER-06 | P1 |  | Ghi chú thay đổi của phiên bản | Changelog và feedback đã xử lý; không tự ghi do AI nếu chưa xác nhận. |
| VER-07 | P1 |  | Khôi phục bản trước thành bản mới | Không rewrite lịch sử; giữ nguồn restore và actor. |
| VER-08 | P1 |  | Version numbering an toàn đồng thời | Unique index hoặc atomic counter; hai upload không cùng số version. |

### IMG — Góp ý trực tiếp trên ảnh

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| IMG-01 | P0 | ★ | Image review canvas | Zoom/pan/fit/reset, tải đúng kích thước; không làm layout nhảy khi tải ảnh. |
| IMG-02 | P0 | ★ | Pin comment theo tọa độ chuẩn hóa | Lưu x/y trong 0..1, version/dimensions; marker đúng khi resize, zoom và mobile. |
| IMG-03 | P0 |  | Thread tại marker | Reply, author/time, resolve/reopen; không chấp nhận reply cross-version/project. |
| IMG-04 | P0 |  | Danh sách feedback và điều hướng | Chọn comment focus marker; chọn marker focus thread; keyboard có thể sử dụng. |
| IMG-05 | P0 |  | Trạng thái open/resolved và bộ lọc | Theo tác giả, trạng thái, version; đếm từ dữ liệu thật và scope viewer. |
| IMG-06 | P0 | ★ | Internal/client-visible feedback | Internal là server permission; client không nhận payload, count hoặc notification của nội bộ. |
| IMG-07 | P1 |  | Vùng chữ nhật và nét đánh dấu | Toạ độ chuẩn hoá, bounds validate; annotation không thay thế nội dung gốc. |
| IMG-08 | P1 |  | Mention và người theo dõi | Chỉ mention người có quyền xem; notify không tiết lộ nội dung ngoài quyền. |
| IMG-09 | P1 |  | Edit/delete comment có lịch sử | Giới hạn quyền, lưu edited/deleted marker; audit khi ảnh hưởng decision. |
| IMG-10 | P1 | ★ | Chuyển feedback thành task | Liên kết source thread/version; resolve task và feedback có quy tắc, không auto đồng nhất sai. |
| IMG-11 | P1 |  | Reaction và đánh dấu quan trọng | Không dùng reaction làm approval; giới hạn tránh spam. |
| IMG-12 | P2 |  | PDF proofing khi bật raw media | Page number và normalized coordinates; không chuyển PDF thành ảnh public mặc định. |

### VID — Góp ý trực tiếp trên video

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| VID-01 | P1 | ★ | Video review player | Play/pause, seek, speed, volume, fullscreen; bắt lỗi codec/network; mobile hoạt động. |
| VID-02 | P1 | ★ | Comment tại timestamp | Lưu milliseconds, validate duration; click comment seek đúng thời điểm của đúng version. |
| VID-03 | P1 | ★ | Comment theo đoạn thời gian | Start/end hợp lệ và hiển thị trên timeline; không vượt duration. |
| VID-04 | P1 |  | Annotation trên frame | Lưu timestamp và normalized geometry; resize/letterbox không lệch vị trí. |
| VID-05 | P1 |  | Timeline marker và bộ lọc | Không lộ internal markers; nhiều marker gần nhau vẫn chọn được. |
| VID-06 | P1 |  | Frame stepping theo khả năng player | Nêu độ chính xác thực tế; không hứa frame-accurate tuyệt đối khi không có frame index. |
| VID-07 | P1 |  | Phím tắt review có trợ giúp | Không chiếm phím khi đang nhập comment; hỗ trợ keyboard focus. |
| VID-08 | P1 |  | Xử lý URL hết hạn khi đang xem | Refresh quyền/URL phù hợp, giữ playback position; revoke không cấp URL mới. |
| VID-09 | P1 |  | Video version comparison | So sánh theo version; đồng bộ seek tùy chọn, không auto map timestamp khi nội dung đã thay đổi. |
| VID-10 | P2 |  | Subtitle/transcript review | Upload subtitle có schema/size, edit theo timestamp; transcript AI cần adapter riêng và consent. |

### APR — Duyệt, vòng sửa và kiểm soát phạm vi

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| APR-01 | P0 | ★ | Gửi yêu cầu duyệt | Chỉ version ready; chỉ định reviewer có quyền; tạo review cycle riêng. |
| APR-02 | P0 | ★ | Approve hoặc request changes | Decision gắn version/cycle/reviewer; double submit idempotent; server reject decision stale theo policy. |
| APR-03 | P0 | ★ | Snapshot bằng chứng duyệt | Actor, version, asset identity/checksum nếu có, thời gian, terms version; không sửa lại snapshot. |
| APR-04 | P0 |  | Thu hồi yêu cầu duyệt trước quyết định | Có lý do và audit; link cũ không còn submit decision được. |
| APR-05 | P0 |  | Người duyệt chính và người góp ý | Commenter không được tự approve; quyền tài chính không ngầm cấp quyền duyệt. |
| APR-06 | P1 | ★ | Duyệt nhiều người | Policy any/all/named approver được version hóa; không đổi giữa cycle để ép kết quả. |
| APR-07 | P1 | ★ | Đếm vòng sửa | Một vòng tính theo review cycle định nghĩa rõ; reply/refresh không tăng vòng; request changes lặp không tăng trùng. |
| APR-08 | P1 | ★ | Cảnh báo hết vòng sửa | Hiện số đã dùng/còn lại từ agreement snapshot; không chặn quyền xem dữ liệu cũ vô lý. |
| APR-09 | P1 | ★ | Change request ngoài phạm vi | Mô tả, chi phí, deadline ảnh hưởng; khách accept/reject; chỉ mở phần phát sinh sau điều kiện đã thoả. |
| APR-10 | P1 |  | Reopen sau approve | Không sửa approval cũ; tạo cycle/version hoặc change request mới theo policy. |
| APR-11 | P1 |  | Reminder, hạn duyệt và overdue | Job idempotent; timezone đúng; không tự approve khi khách im lặng trừ thỏa thuận riêng rõ ràng và chủ động bật. |
| APR-12 | P1 | ★ | Gói biên bản bàn giao/duyệt | Export snapshot và timeline theo quyền; thể hiện đây là xác nhận nghiệp vụ, không tuyên bố chữ ký số hợp pháp. |

### COM — Trao đổi, thông báo và lịch hoạt động

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| COM-01 | P0 |  | Thảo luận dự án theo thread | Phân biệt nội bộ/khách; sanitize rich text; không cho HTML/script tùy ý. |
| COM-02 | P0 |  | In-app notification center | Read/unread, deep link đúng scope; khi mất quyền không xem lại payload nhạy cảm. |
| COM-03 | P0 |  | Thông báo sự kiện quan trọng | Invite, mention, version mới, request changes, approve, invoice; chống gửi lặp. |
| COM-04 | P0 |  | Notification preferences | Theo loại và kênh; sự kiện bảo mật thiết yếu có policy riêng. |
| COM-05 | P1 |  | Transactional email templates | Việt/Anh, link absolute đúng origin, tránh chứa private file URL lâu dài; preview local không gửi thật. |
| COM-06 | P1 |  | Email queue và retry | Backoff, max attempts, idempotency key; không tự retry vô hạn làm hết quota. |
| COM-07 | P1 |  | Digest và quiet hours | Timezone theo user; gom sự kiện, kiểm tra lại quyền khi gửi. |
| COM-08 | P1 |  | Activity feed xuyên dự án | Pagination/filter theo quyền; không query toàn bộ tenant rồi lọc ở client. |
| COM-09 | P1 |  | Thông báo được gửi/đọc có giới hạn | Phân biệt delivered/open/read; không tuyên bố email đã đọc chỉ từ pixel. |
| COM-10 | P2 |  | Web push khi được cấp quyền | Opt-in rõ, unsubscribe; không gửi dữ liệu nhạy cảm lên notification lock screen. |

### QUO — Báo giá, thoả thuận và onboarding thương mại

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| QUO-01 | P1 | ★ | Quote builder | Line item, quantity, unit price, discount, tax setting, currency; tiền tính ở server theo quy tắc rõ. |
| QUO-02 | P1 | ★ | Mẫu báo giá và bộ dịch vụ | Version template, điều khoản, deliverable, revision cap và payment schedule. |
| QUO-03 | P1 |  | Quote version và thời hạn | Đã gửi/accept là snapshot; sửa tạo version mới; link quote cũ hiển thị trạng thái đúng. |
| QUO-04 | P1 | ★ | Khách chấp thuận/từ chối báo giá | Actor hợp lệ, timestamp, terms snapshot; không accept quote hết hạn/đã thay thế. |
| QUO-05 | P1 |  | Đặt cọc và mốc thanh toán | Phần trăm/số tiền, tổng không sai; due date rõ; không tự thu tiền khi chỉ accept. |
| QUO-06 | P1 |  | Agreement nghiệp vụ | Nội dung scope/timeline/revisions; lưu acceptance, không quảng cáo là e-sign pháp lý được chứng nhận. |
| QUO-07 | P1 |  | Quote thành project/invoice | Idempotent, mapping source; acceptance không nhân đôi project khi retry. |
| QUO-08 | P1 |  | Client onboarding checklist | Thông tin liên hệ, brand assets, brief, đặt cọc; chỉ mở công việc theo policy đã chọn. |
| QUO-09 | P2 |  | Chữ ký điện tử qua provider | Capability/country/fees/consent thật; không mock chữ ký kéo thả rồi gọi qualified signature. |

### INV — Tiền studio thu của khách hàng

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| INV-01 | P1 | ★ | Invoice/yêu cầu thanh toán thương mại | Number theo workspace, snapshot khách/dòng tiền; không gọi là hoá đơn điện tử thuế nếu chưa tích hợp hợp lệ. |
| INV-02 | P1 |  | Tính tiền và làm tròn | Integer minor units theo currency, VND không tự nhân 100; tổng nhất quán với quote. |
| INV-03 | P1 | ★ | Thanh toán một phần và nhiều đợt | Balance từ ledger; nhiều payment allocations; không sửa tổng cũ để khớp tiền về. |
| INV-04 | P1 | ★ | Chuyển khoản và đối soát thủ công | Reference riêng, pending verification; admin xác minh bằng bằng chứng ngân hàng thật, không tin screenshot của khách. |
| INV-05 | P1 |  | Biên lai và lịch sử payment | Immutable payment record, actor, reference, attachment được bảo vệ; không lộ toàn bộ giao dịch ngân hàng. |
| INV-06 | P1 |  | Công nợ và overdue | Due date theo timezone, reminder có giới hạn; payment cập nhật thì dừng nhắc. |
| INV-07 | P1 | ★ | Payment gate khi bàn giao | Chặn quyền tải original ở server; phân biệt preview và bản bàn giao; không chỉ khóa nút FE. |
| INV-08 | P1 |  | Void, credit adjustment và refund | Không xóa payment thành công; bút toán đảo có reason; refund request không đồng nghĩa tiền đã trả. |
| INV-09 | P1 |  | Xuất chứng từ và báo cáo thu | HTML/PDF print và CSV; thoát CSV formula injection; quyền xem tài chính riêng. |
| INV-10 | P1 |  | Khách xem khoản phải trả | Chỉ client billing contact phù hợp; không thấy doanh thu/margin nội bộ. |
| INV-11 | P2 |  | Payment gateway adapter | Xác minh merchant country, currency, phí, KYC; webhook signature/replay protection; không mặc định mọi người ở VN dùng được Stripe. |
| INV-12 | P2 |  | Thu tiền định kỳ của studio | Provider-supported mandate/cancel/refund; baseline có thể tạo yêu cầu thanh toán định kỳ thủ công, không giả auto-charge. |

### BIL — Tiền người dùng trả cho SaaS ClientSpace

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| BIL-01 | P0 | ★ | Plan catalog có version | Feature, seat, project, storage, active request và pricing config; không hardcode quyền ở component. |
| BIL-02 | P0 | ★ | Entitlement enforcement server-side | Mọi API/action/upload/job kiểm tra feature/quota; sửa localStorage hoặc URL không mở được gói. |
| BIL-03 | P0 |  | Free/trial/paid và trạng thái subscription | Trial có expiry rõ; active, past_due, canceled có quy tắc; không reset trial bằng đổi workspace đơn giản. |
| BIL-04 | P0 | ★ | Đăng ký gói bằng chuyển khoản thủ công | Payment order có ID/currency/amount/plan snapshot; admin đối soát và activate idempotent. |
| BIL-05 | P0 |  | Tách billing owner và workspace members | Chỉ người đủ quyền đổi gói/xem thông tin nhạy cảm; owner transfer xử lý quyền billing. |
| BIL-06 | P0 |  | Usage dashboard | Used/limit và dự báo đơn giản có giả định; thông báo trước khi chặn; quota có reservation. |
| BIL-07 | P1 | ★ | Upgrade và ngày có hiệu lực | Manual baseline quy tắc rõ, không ngầm prorate; auto prorate chỉ khi provider hỗ trợ và đã test. |
| BIL-08 | P1 |  | Downgrade và vượt quota | Không xóa dữ liệu trả tiền trước đó; ngừng tạo mới vượt mức, cho xem/export theo policy. |
| BIL-09 | P1 |  | Gia hạn, hủy và grace period | Không giả recurring charge; quyền lợi sau cancel/end được xác định; reminder không làm spam. |
| BIL-10 | P1 |  | Coupon và ưu đãi | Expiry, usage cap, currency/plan scope, atomic redemption; không áp dụng hai lần do retry. |
| BIL-11 | P1 |  | SaaS payment ledger và refund | Tách hoàn toàn ledger invoice của studio; reversal/audit không làm mất lịch sử. |
| BIL-12 | P1 |  | Billing history và biên nhận | Chủ workspace xem payment order, trạng thái, lý do từ chối; không thấy secret provider. |
| BIL-13 | P1 |  | Entitlement reconciliation | Quyền derive từ subscription/payment hợp lệ; sửa tay có expiry/reason; detect drift. |
| BIL-14 | P2 |  | Checkout và subscription tự động | Provider adapter, signed webhook, out-of-order events, sandbox/live tách; chưa có merchant account thì blocked_external. |

### TIM — Theo dõi thời gian, retainer và hiệu quả

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| TIM-01 | P1 | ★ | Timer theo task/project | Một user có tối đa một timer đang chạy theo policy; restart app không mất thời điểm bắt đầu. |
| TIM-02 | P1 |  | Nhập giờ thủ công và sửa giờ | Khoảng thời gian hợp lệ, reason/history, chống overlap theo policy. |
| TIM-03 | P1 |  | Billable/non-billable và rate snapshot | Rate gắn thời điểm ghi nhận, chỉ người có quyền xem; đổi rate không sửa lịch sử. |
| TIM-04 | P1 |  | Timesheet và duyệt giờ | Submit/approve/reject/lock; không cho sửa âm thầm giờ đã invoiced. |
| TIM-05 | P1 | ★ | Retainer theo giờ/credit | Kỳ, số dư, rollover/cap, expiry và ledger; tiêu hao nguyên tử, không âm nếu không cho phép. |
| TIM-06 | P1 | ★ | Ước tính so với thực tế | Variance theo task/project, không lẫn dữ liệu thiếu với 0; rõ nguồn số liệu. |
| TIM-07 | P1 |  | Budget và cảnh báo vượt | Threshold cấu hình, thông báo dedupe; không tự dừng dự án nếu chưa bật policy. |
| TIM-08 | P1 | ★ | Margin ước tính của dự án | Revenue/cost được định nghĩa, phân biệt cash và accrual; không gắn nhãn báo cáo kế toán kiểm toán. |
| TIM-09 | P2 |  | Invoice từ giờ đã duyệt | Chọn time entries, chống bill trùng; khóa/liên kết rõ, void có quy tắc giải phóng. |

### REP — Dashboard và báo cáo có giá trị kinh doanh

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| REP-01 | P0 |  | Dashboard studio | Việc chờ khách, quá hạn, request mới, approval pending; số liệu có khoảng thời gian và quyền. |
| REP-02 | P0 |  | Dashboard cá nhân | My tasks, mentions, reviews cần xử lý; không cần xem toàn bộ workspace để dùng được. |
| REP-03 | P1 | ★ | Approval turnaround và revision count | Định nghĩa thời gian bắt đầu/kết thúc, timezone, sample size; không cộng cycle bị hủy sai. |
| REP-04 | P1 |  | Delivery và workload report | On-time/late dựa deadline snapshot; phân biệt thiếu dữ liệu với hoàn thành đúng hạn. |
| REP-05 | P1 | ★ | Revenue/receivable report | Dựa payment ledger/invoice đúng loại; không cộng SaaS revenue vào doanh thu studio. |
| REP-06 | P1 | ★ | Client/project profitability | Theo cost rate snapshot và time entries; client không xem số liệu margin của studio. |
| REP-07 | P1 |  | Product activation funnel cho SaaS owner | Signup→project→upload→feedback→approval→paid; event tenant-safe và không ghi nội dung khách. |
| REP-08 | P1 |  | Usage và health report | Storage, jobs, email, uploads failed; phân biệt ước tính nội bộ và số provider xác nhận. |
| REP-09 | P1 |  | CSV/JSON export có quyền | Snapshot scope, pagination, formula escaping, retention; export không phải backup đầy đủ nếu thiếu media. |
| REP-10 | P2 |  | Scheduled reports | Job bounded, email quota và quyền kiểm tra lại lúc chạy; không dựa setInterval trong process ngủ. |

### BRD — Thương hiệu, ngôn ngữ và trải nghiệm trả phí

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| BRD-01 | P0 |  | Design system nhất quán | Token màu/spacing/type, components accessible; đầy đủ hover/focus/loading/error/empty/disabled. |
| BRD-02 | P0 |  | Responsive desktop/tablet/mobile | Client review không cần desktop; bảng rộng có cách dùng trên mobile. |
| BRD-03 | P1 | ★ | Logo, màu và tên portal của studio | Chỉ cấu hình allowlist; contrast được kiểm tra; không chèn HTML/JS tuỳ ý. |
| BRD-04 | P1 | ★ | White-label theo gói | Ẩn branding ở đúng màn hình/email được hỗ trợ; không hứa domain riêng nếu chưa có. |
| BRD-05 | P1 |  | Light/dark/system theme | Không nháy theme nghiêm trọng; annotation vẫn nhìn rõ trên ảnh sáng/tối. |
| BRD-06 | P1 |  | Tiếng Việt/Anh và timezone | Không hardcode chuỗi rải rác; date/number/currency theo locale; nội dung người dùng không tự dịch. |
| BRD-07 | P1 |  | Notification và email branding | Sender hợp lệ, studio branding theo quyền; không giả email gửi từ domain khách chưa xác minh. |
| BRD-08 | P2 | ★ | Custom domain portal | Domain ownership/TLS/host routing, chống tenant takeover; quota host được kiểm tra, không tự đăng ký domain tốn tiền. |
| BRD-09 | P2 |  | Template thư viện theo ngành | Preview, version, copy và hướng dẫn; không dùng tài nguyên mẫu vi phạm bản quyền. |
| BRD-10 | P2 |  | PWA installable | Manifest/icons và update; không offline-cache dữ liệu tài chính/private media mặc định. |

### AUT — Tự động hoá và tích hợp

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| AUT-01 | P1 |  | Rules nhắc hạn đơn giản | Event/condition/action có allowlist; không thực thi code do người dùng nhập. |
| AUT-02 | P1 |  | Job queue bền vững trong MongoDB | Claim với lease, retry, idempotency, dead-letter; không mất việc khi host restart. |
| AUT-03 | P1 |  | Job runner không phụ thuộc host luôn thức | Có lệnh local và endpoint có secret; cron ngoài là tùy chọn sau kiểm tra quota, không đánh thức host giả để né hạn chế. |
| AUT-04 | P1 |  | Inbound webhook framework | Raw body signature verify, timestamp tolerance, event ID dedupe; không xử lý trước khi xác minh. |
| AUT-05 | P2 | ★ | Outbound webhook theo workspace | URL allowlist/SSRF guard, secret signing, retry, delivery history; không cho gọi IP nội bộ/metadata service. |
| AUT-06 | P2 |  | API key và API có scope | Hash key, chỉ hiện secret lúc tạo, expire/revoke, rate limit; endpoint tenant-bound. |
| AUT-07 | P2 |  | Calendar integration | OAuth scope tối thiểu, token encrypted/revoke; không đồng bộ lịch riêng tư mặc định. |
| AUT-08 | P2 |  | Google Drive reference/import | Không bypass quyền file; size limit, duplicate handling và consent; không bật remote fetch URL tùy ý. |
| AUT-09 | P2 |  | Zapier/Make qua webhook | Tài liệu payload version và ví dụ thật; không quảng cáo tích hợp native nếu chỉ có generic webhook. |
| AUT-10 | P2 | ★ | Service credits và gói productized | Mua/dùng/hoàn/expire có ledger riêng; booking/request không tiêu hai lần. |

### AIX — AI tuỳ chọn, không làm dependency cho sản phẩm cốt lõi

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| AIX-01 | P2 | ★ | Tóm tắt phản hồi theo version | Chỉ input được phép đọc, dẫn link comment nguồn; kết quả nháp để người dùng xác nhận. |
| AIX-02 | P2 | ★ | Chuyển phản hồi thành task nháp | Không tự giao việc hoặc đổi deadline khi chưa chấp thuận; tránh task trùng. |
| AIX-03 | P2 |  | Kiểm tra brief thiếu thông tin | Gợi ý câu hỏi, không bịa yêu cầu khách; ghi rõ đây là trợ giúp AI. |
| AIX-04 | P2 |  | Soạn cập nhật tiến độ/email | Không tự gửi; người dùng review, có source context và redaction dữ liệu nhạy cảm. |
| AIX-05 | P2 |  | Tìm kiếm trợ lý trong workspace | Retrieval tenant/project scoped, citation; không để prompt injection từ tài liệu gọi tool đặc quyền. |
| AIX-06 | P2 |  | Transcript video qua adapter | Consent, loại dữ liệu, thời hạn lưu, provider cost; không gọi add-on có phí âm thầm. |
| AIX-07 | P2 |  | AI quota và spend cap | Token/cost estimation, rate limits, opt-in, provider logs redacted; Claude Pro không được xem là API credit. |
| AIX-08 | P2 |  | Không có API thì sản phẩm vẫn đầy đủ luồng chính | Hide/disable AI rõ ràng; không fake AI bằng canned response trong production. |

### ADM — Quản trị SaaS, hỗ trợ và chống lạm dụng

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| ADM-01 | P0 |  | Platform admin tách workspace owner | Chỉ allowlist/role server-side; account tenant không tự nâng thành platform admin. |
| ADM-02 | P0 |  | Quản lý workspace và trạng thái dịch vụ | Search metadata tối thiểu, suspend/restore có reason và audit; không tự đọc private content. |
| ADM-03 | P0 | ★ | Đối soát mua gói và cấp entitlement | Cần role phù hợp, amount/currency/reference khớp; action idempotent, lưu người duyệt. |
| ADM-04 | P0 |  | Audit thao tác quản trị | Append-only ở cấp ứng dụng; không quảng cáo tamper-proof khi admin DB vẫn sửa được. |
| ADM-05 | P1 |  | Support ticket và lịch sử xử lý | Scope riêng, attachment có quyền; consent trước khi truy cập dữ liệu khách. |
| ADM-06 | P1 |  | Support access tạm thời | Consent, phạm vi, thời hạn, audit và banner; không silent impersonation. |
| ADM-07 | P1 |  | Feature flags và cấu hình rollout | Server-controlled, không dùng flag client làm security; rollback được. |
| ADM-08 | P1 |  | Abuse report và xử lý nội dung | Quy trình report, hạn chế upload, appeals; không tự công khai nội dung bị report. |
| ADM-09 | P1 |  | Payment reconciliation console | Pending, unmatched, duplicate, rejected, refunded; không sửa bank evidence để hợp thức hóa. |
| ADM-10 | P1 |  | Provider capability và quota console | Cấu hình hợp lệ/thiếu/cạn quota; không hiện secrets, không gọi admin API mỗi request. |
| ADM-11 | P1 |  | Email suppression và delivery failures | Bounce/complaint xử lý nếu provider hỗ trợ; dừng gửi tới địa chỉ bị suppression. |
| ADM-12 | P2 |  | Thông báo hệ thống và maintenance mode | Phân biệt thông báo vận hành với marketing; bảo vệ login/admin recovery. |

### SEC — Bảo mật, dữ liệu và độ tin cậy

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| SEC-01 | P0 |  | Validation và DTO allowlist | Chặn NoSQL operators, unknown writable fields, object ID sai, payload quá lớn; không spread body vào query. |
| SEC-02 | P0 |  | CSRF, origin và cookie security | SameSite/Secure/HttpOnly phù hợp; mutation xác minh origin; OAuth state/PKCE theo library. |
| SEC-03 | P0 |  | XSS và rich text policy | Allowlist sanitizer, CSP phù hợp, không render HTML thô; link scheme validation. |
| SEC-04 | P0 |  | Durable rate limiting | Login/invite/upload/review/payment endpoints có limit; in-memory-only không đủ trên nhiều instance/restart. |
| SEC-05 | P0 |  | Secret management và log redaction | Không commit .env; URI, tokens, signed URLs và payment identifiers nhạy cảm được che. |
| SEC-06 | P0 |  | Private data caching policy | Không public-cache payload tenant/auth; tenant/user nằm trong key nếu có cache; clear khi đổi quyền. |
| SEC-07 | P0 |  | Idempotency và concurrency | Unique keys, conditional update, transaction khi cần; không xử lý tiền/quota bằng read-then-write không bảo vệ. |
| SEC-08 | P0 |  | Safe error handling | Error code + request ID; không trả stack/DB URI; trường hợp denied không leak tên resource tenant khác. |
| SEC-09 | P1 |  | Backup và restore drill | Có script export metadata, manifest media và quy trình restore vào sandbox; không coi CSV là full backup. |
| SEC-10 | P1 |  | Retention, soft delete và purge | TTL cleanup không được coi là tức thì; legal/accounting retention có policy được chủ dự án duyệt. |
| SEC-11 | P1 |  | Export và xoá dữ liệu theo scope | Không xóa shared identity của workspace khác; jobs/media/billing retention được xử lý rõ. |
| SEC-12 | P1 |  | Dependencies và asset licenses | Kiểm tra giấy phép, audit advisories thực tế; không chạy package chưa rõ nguồn để lấy UI. |
| SEC-13 | P1 |  | Accessibility và keyboard support | Form labels, focus trap, contrast, reduced motion, alternative controls cho annotation. |
| SEC-14 | P1 |  | Health/readiness và incident tools | Health không lộ DB info; DB timeout rõ; degraded mode không trả thành công giả. |
| SEC-15 | P1 |  | Security event và anomaly logs | Login failures, repeated access denials, excessive upload/signing; retention và quyền admin rõ. |
| SEC-16 | P2 |  | SSO/SCIM và IP policies doanh nghiệp | Chỉ bật khi provider/tài khoản hỗ trợ, domain verification; không dựng màn hình config không có enforcement. |

### OPS — Vận hành, triển khai và chất lượng sản phẩm

| ID | Mức | Giá trị | Tính năng | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| OPS-01 | P0 |  | Local setup tái lập | README + .env.example + lockfile; setup không cần paid service bắt buộc. |
| OPS-02 | P0 |  | Seed demo có chủ đích | Nhiều tenant, role và trạng thái; dữ liệu tổng hợp, không secret hoặc dữ liệu người thật. |
| OPS-03 | P0 |  | GitLab CI checks | Typecheck, lint, test cần thiết, build; cache an toàn, biến protected; không lộ credentials trong log. |
| OPS-04 | P0 |  | Render deployment full stack | Build/start/PORT/health đúng; xử lý cold start; không dùng static export rồi đòi API hoạt động. |
| OPS-05 | P0 |  | Atlas index/bootstrap migration | Index versioned, chạy riêng có kiểm soát; không createIndex trên mỗi request. |
| OPS-06 | P0 |  | Cloudinary setup có khả năng kiểm chứng | Upload preset, signed/private behavior và quota đã test; không dùng sample cloud production. |
| OPS-07 | P0 |  | Trạng thái UI hoàn chỉnh | Loading/skeleton/empty/error/retry/success, offline notice phù hợp; không có action chết. |
| OPS-08 | P1 |  | Structured logs và request correlation | Không log nội dung khách; lỗi job/payment truy vết được bằng ID đã redacted. |
| OPS-09 | P1 |  | Performance budget và đo thật | List phân trang, aggregate có index, lazy media; báo môi trường và điều kiện đo, không bịa Lighthouse score. |
| OPS-10 | P1 |  | Release, rollback và migration compatibility | Deploy mới không phá session/data cũ; backup trước thay đổi phá hủy; không tự publish live khi chưa được yêu cầu. |
| OPS-11 | P1 |  | Integration smoke tests sau deploy | Login, tenant isolation, upload, feedback, approval, billing manual; ghi ngày và kết quả thật. |
| OPS-12 | P1 |  | Runbook cho quota/provider outage | Giảm chức năng có kiểm soát, giữ dữ liệu, retry và thông báo rõ; không tự bật overage. |
| OPS-13 | P1 |  | Cost và upgrade thresholds | Theo dõi provider dashboard + internal meter; khi cần upgrade giải thích bằng usage thực tế. |
| OPS-14 | P2 |  | Data portability và migration host | Export schema version, media manifest, restore script; không khóa khách vào host hoặc secret URL cũ. |


## 7. Vai trò và ma trận quyền tối thiểu

Quyền ở bảng này là mặc định khởi tạo, vẫn phải giao với project membership, client organization và entitlement. Role ở workspace A không có ý nghĩa ở workspace B. Client contact có thêm scope reviewer/approver/billing contact; không gộp thành một quyền toàn năng.

| Hành động | Owner | Admin | Manager | Member | Client |
|---|---|---|---|---|---|
| Chuyển owner/đóng workspace | Có, reauth | Không | Không | Không | Không |
| Đổi gói SaaS/thông tin billing | Có | Chỉ khi được giao billing | Không mặc định | Không | Không |
| Mời internal member/đổi role | Có | Theo policy, không vượt owner | Không mặc định | Không | Không |
| Tạo/quản lý dự án | Có | Có | Dự án được quản lý | Chỉ theo quyền dự án | Không mặc định |
| Xem dự án | Theo policy workspace | Theo policy workspace | Được gán | Được gán | Được chia sẻ |
| Internal notes/cost rates/margin | Có | Theo permission | Theo permission | Không mặc định | Không |
| Upload phiên bản | Có | Có | Theo dự án | Theo permission | Chỉ khu vực brief/attachment được phép |
| Góp ý bản được publish | Có | Có | Có theo dự án | Có theo dự án | Reviewer được cấp |
| Approve thay khách | Không mặc định | Không mặc định | Không mặc định | Không | Approver được chỉ định |
| Xem/thanh toán invoice studio | Có | Financial permission | Financial permission | Không mặc định | Billing contact |
| Xác nhận chuyển khoản khách | Financial permission | Financial permission | Chỉ khi được cấp | Không | Không |
| Xác nhận thanh toán gói SaaS | Không | Không | Không | Không | Không |
| Platform admin xác nhận SaaS payment | Chỉ tài khoản platform admin riêng, có audit; workspace role không đủ |||||

Platform admin không mặc nhiên có quyền đọc file/bình luận riêng tư. Khi cần hỗ trợ, có quy trình consent và quyền tạm thời. Không dùng `isAdmin` toàn cục cho mọi trường hợp.

## 8. Các luồng nghiệp vụ bắt buộc phải chạy xuyên suốt

### 8.1 Studio bắt đầu dùng sản phẩm

Đăng nhập → tạo workspace → chọn ngành/timezone → tạo hoặc chọn mẫu dự án → thêm khách → mời khách → thêm deliverable → upload phiên bản → publish cho khách → nhận feedback → cập nhật → nhận approval → bàn giao → xem báo cáo. Đo activation khi có khách thật phản hồi/duyệt, không tính chỉ tạo account là thành công.

### 8.2 Khách review ảnh trên điện thoại

Mở invite → xác minh danh tính → chỉ thấy dự án của mình → mở ảnh → pin comment → reply → xem v2 → nhận biết phản hồi nào thuộc v1 → approve v2 với lời xác nhận rõ → xem biên bản. Khách không bắt buộc cài app hoặc học một bảng quản lý phức tạp.

### 8.3 Studio review video

Tạo upload intent → upload trực tiếp → xử lý/ready → publish version → client mở player → timestamp comment/range → tạo task từ feedback → upload v2 → gửi vòng duyệt tiếp theo. Xử lý URL media hết hạn, codec không hỗ trợ và mạng ngắt; không mất phần bình luận người dùng đang soạn.

### 8.4 Phát sinh ngoài phạm vi

Agreement có 2 vòng sửa → vòng 1 request changes → vòng 2 request changes → khách muốn đổi concept → hệ thống cảnh báo đã hết vòng → studio tạo change request có chi phí/thời hạn → khách accept → tạo phần việc và payment milestone liên quan. Không tự tăng phí hoặc tự chấp nhận thay khách.

### 8.5 Thu tiền và bàn giao của studio

Quote accept → yêu cầu đặt cọc → khách báo đã chuyển → trạng thái pending verification → người có quyền đối soát → ghi nhận payment → công việc được mở theo policy → duyệt sản phẩm → thanh toán phần còn lại → mở quyền tải bản bàn giao. Nếu payment bị đảo hoặc refund, entitlement bàn giao được xử lý theo policy và lịch sử vẫn giữ nguyên.

Không thể ngăn người đã xem nội dung chụp màn hình hoặc giữ file đã tải. Payment gate chỉ kiểm soát quyền truy cập/tải do hệ thống cấp. Nếu preview được tạo, bản gốc và preview là hai asset được quản lý; bản preview không được vô tình là bản full chất lượng cao đã public trước thanh toán.

### 8.6 Chủ workspace mua gói SaaS

Chọn plan/version → server tạo order có amount/currency/reference → hiển thị hướng dẫn chuyển khoản → buyer báo thanh toán → platform admin đối chiếu dữ liệu ngân hàng → confirm bằng idempotency key → ledger được ghi → subscription và entitlements cập nhật → usage dashboard phản ánh gói mới. Click lại confirm, retry mạng hoặc webhook đến sau không gia hạn thêm lần thứ hai.

### 8.7 Hủy/gia hạn/hạ gói

Hiển thị ngày hết hạn và tác động → chủ workspace xác nhận → server ghi effective date → đến hạn áp dụng đúng gói → dữ liệu cũ vẫn xem/export theo policy → chặn tạo tài nguyên mới khi vượt quota. Không xóa dữ liệu, auto-charge hoặc tính prorate tùy tiện.

### 8.8 Sự cố và phục hồi

Host ngủ/restart trong lúc job gửi mail, upload hoặc confirm payment → tác vụ có trạng thái bền → retry theo idempotency → UI phản ánh pending/failed đúng → admin xem và replay có audit. Mất provider không đồng nghĩa giao dịch thành công. Việc restore dữ liệu thử nghiệm phải kiểm chứng quan hệ và entitlement.

## 9. State machines và bất biến nghiệp vụ quan trọng

### 9.1 Trạng thái tài nguyên

| Resource | Trạng thái chính | Quy tắc |
|---|---|---|
| Request | draft → submitted → needs_info/accepted/rejected → in_progress → delivered → closed | Transition theo role; resubmit không tạo request mới trừ chủ động clone |
| Project | planned → active ↔ waiting_client/on_hold → completed → archived | Hoàn thành theo policy milestone; archive không xóa lịch sử |
| Upload intent | issued → uploading → validating → finalized; failed/expired | Expiry ứng dụng kiểm tra ngay, không chờ TTL MongoDB |
| Asset | processing → ready/failed → deletion_pending → deleted | Không publish asset processing hoặc sai tenant |
| Review cycle | draft → requested → changes_requested/approved/canceled/expired | Decision terminal bất biến; reopen tạo cycle mới |
| Quote | draft → sent → accepted/rejected/expired/superseded | Accepted snapshot không bị sửa tại chỗ |
| Invoice studio | draft → issued → partially_paid/paid/overdue/void | Overdue có thể derive từ due date; payment/refund ở ledger riêng |
| Payment | created → pending_verification → confirmed/rejected; reversed/refunded bằng record liên quan | Không sửa payment confirmed thành số khác |
| SaaS subscription | free/trialing → active → past_due/grace/canceled/expired | Định nghĩa rõ canceled là dừng gia hạn hay mất quyền tức thời |
| Job | pending → running → succeeded; retry_wait/dead_letter | Lease hết hạn có thể reclaim; side effect phải idempotent |

### 9.2 Approval và revisions

1. Approval tham chiếu `workspaceId`, `projectId`, `deliverableId`, `versionId`, `reviewCycleId`, `reviewerId`, `policyVersion` và asset identity snapshot.
2. Version không đổi sau publish. Asset file được thay thì tạo version mới; `public_id` không được tái sử dụng để tráo bản đã duyệt.
3. Dùng version/ETag và conditional update để tránh duyệt nhầm khi state đổi trong lúc mở màn hình. Theo policy mặc định chỉ current requested version được approve; bản cũ trả `VERSION_SUPERSEDED` và yêu cầu xem lại.
4. Cập nhật nhiều resource liên quan cần transaction nếu deployment hỗ trợ; kiểm tra thực tế Atlas Free và driver. Khi không thể dùng transaction, thiết kế operation state/outbox và conditional writes có kiểm thử; không bỏ atomicity ở tiền/quota.
5. Reviewer bị revoke trước submit không được duyệt. Decision đã xảy ra hợp lệ vẫn giữ lịch sử kể cả người đó rời client organization.
6. Nhiều người duyệt theo policy `all` chỉ complete khi đủ reviewer hợp lệ trong snapshot; policy change chỉ áp dụng cycle mới.
7. Bình luận, reaction, tải file, xem link hoặc im lặng không được tự coi là approval.
8. Một revision round tăng khi một cycle đủ điều kiện kết thúc bằng request changes. Double submit, reply hoặc mở lại trang không tăng.
9. Số vòng sửa là agreement snapshot; sửa template không làm thay đổi hợp đồng/dự án đang chạy.
10. Export approval là biên bản xác nhận nghiệp vụ. Không tự gọi là chứng từ chữ ký số hay bằng chứng pháp lý bảo đảm thắng tranh chấp.

### 9.3 Tiền, ledger và quyền lợi gói — yêu cầu đặc biệt nghiêm

1. Phân biệt hai sổ: `studio_*` cho studio ↔ khách và `saas_*` cho ClientSpace ↔ workspace. Không tái dùng một invoice collection không có discriminator và authorization rõ ràng.
2. Tiền không dùng floating point tuỳ tiện. Lưu integer minor units theo currency và decimal arithmetic thích hợp; VND có quy tắc minor unit khác USD. Quantity có scale được kiểm soát.
3. Tax/discount/fixed fee áp dụng theo thứ tự định nghĩa, có snapshot, rounding nhất quán. Không khẳng định tuân thủ thuế Việt Nam chỉ từ công thức.
4. Browser không quyết định `amount`, `paid`, `plan`, `role`, `workspaceId`, `refundStatus` hoặc `entitlements`. Server lấy thông tin từ catalog và quyền thực tế.
5. Mỗi payment provider reference/order id là unique trong phạm vi hợp lý. Webhook event ID dedupe riêng; một payment có thể có nhiều webhook event.
6. Verify signature từ raw body, timestamp và account/context trước side effect. Không tin trang redirect success hoặc client callback là bằng chứng thanh toán.
7. So khớp order, workspace/merchant, amount, currency và expected state. Thiếu/trùng/thừa tiền vào hàng chờ đối soát, không tự kích hoạt vô điều kiện.
8. Confirm manual payment ghi actor, thời gian, source evidence reference và reason. Người mua không được confirm của chính mình qua workspace role.
9. Upload biên lai là hỗ trợ đối soát, không là xác minh ngân hàng. Không dùng OCR/AI quyết định tiền đã về.
10. Ledger append-only ở application layer. Sửa sai bằng adjustment/reversal gắn original; không xoá confirmed payment để làm sạch UI.
11. Subscription thay đổi và ledger ghi nhận phải atomic hoặc có reconcile job đảm bảo crash recovery. Unique business key ngăn cùng payment cấp quyền hai lần.
12. Thứ tự webhook có thể đảo. Không để sự kiện `pending` cũ ghi đè `confirmed`; refund/chargeback cần transition và reconciliation rõ.
13. Renewal baseline là thủ công: ghi kỳ và ngày hiệu lực. Auto-charge chỉ hiện khi merchant/provider thật có capability đó.
14. Trước khi refund, giới hạn số tiền còn được hoàn và payment allocation; concurrency không hoàn quá tiền đã nhận. Request refund khác với refund confirmed từ provider/ngân hàng.
15. Downgrade không xóa dữ liệu. Khi over quota, có policy read-only/grace và đường export; không khóa khách khỏi dữ liệu ngay lập tức mà không thông báo.
16. Mỗi quota có resource, window, unit, limit và enforcement point. Seat chỉ tính role được xác định; pending invite có reserve hay không phải rõ.
17. Upload quota dùng reservation có expiry và reconcile. Nếu tài khoản Cloudinary free không thể cưỡng chế hard cap bytes trước upload bằng preset/policy, không giả vờ tuyệt đối: kết hợp preset provider, ứng dụng limit bảo thủ, kiểm tra bytes thật, cleanup và cảnh báo phần rủi ro còn lại.
18. `planCatalogVersion` snapshot để đổi pricing sau này không sửa đơn đã tạo. Không hiện giá “đã được thị trường xác nhận” từ số tự đặt.
19. Ràng buộc spend provider nằm ở cấp toàn tài khoản, không chỉ mỗi tenant. Tổng tenant quotas phải nằm trong ngân sách provider với buffer; bật feature cần budget toàn hệ thống.
20. Việc kiểm tra quota/entitlement phải nằm ở server, cả background jobs và public scoped links. UI chỉ hiển thị, không làm nguồn sự thật.
21. Không cộng trực tiếp doanh thu USD và VND. Báo cáo mặc định tách theo currency; nếu quy đổi phải lưu rate, nguồn, thời điểm và đánh dấu số quy đổi tham khảo. Một invoice và các allocations của nó có cùng currency theo baseline.
22. Payment quá hạn, trả thiếu, trả thừa và không có reference đều có luồng đối soát. Khoản trả thừa không tự biến thành credit được tiêu cho tenant khác; credit cần chủ sở hữu và ledger rõ ràng.
23. Không tự trở thành ví điện tử, đơn vị giữ hộ tiền hoặc marketplace payout. Baseline studio dùng tài khoản ngân hàng/merchant của mình; ClientSpace theo dõi xác nhận nghiệp vụ. Muốn thu hộ/chia tiền phải có thiết kế và provider phù hợp được duyệt riêng.
24. Secrets OAuth refresh token, integration token hoặc tài khoản kết nối cần lưu phải mã hoá phía server bằng thư viện tin cậy; có rotation/key version và không dùng khóa hardcode. Password và bearer token định danh thì hash theo mục đích, không mã hoá để hiện lại.
25. Promotion, grace, entitlement override và credit có ngày hiệu lực/hết hạn; job trễ không kéo dài quyền ngoài policy vì service kiểm tra thời gian hiện tại ngay khi xử lý request.

## 10. Mô hình dữ liệu MongoDB

Thiết kế theo access pattern, tách collection tăng trưởng không giới hạn. Dưới đây là mô hình logic đề xuất; có thể gộp các loại tương tự nếu bảo toàn scope/quyền và ghi ADR. Không buộc có hàng chục collection chỉ để khớp tên, nhưng không nhúng mọi dữ liệu trong một document.

| Nhóm | Collections/entities và field quan trọng |
|---|---|
| Identity | users, authAccounts, sessions, verificationTokens, recoveryCodes; verified identity, token hashes, expiresAt |
| Tenancy | workspaces, memberships, invitations, groups, projectMembers; role/status/permission version |
| Client CRM | clientOrganizations, clientContacts, clientProjectAccess, brandKits, leads; contact roles và scope |
| Work | projects, milestones, tasks, taskDependencies, requests, serviceCatalog, formTemplates, formSubmissions |
| Proofing | deliverables, assetVersions, reviewCycles, comments, annotations, reviewDecisions; immutable version linkage |
| Media | mediaAssets, uploadIntents, quotaReservations, assetReferences, deletionOperations |
| Agreements | quoteVersions, agreementAcceptances, changeRequests; scope/pricing/revision snapshots |
| Studio finance | studioInvoices, studioPayments, studioPaymentAllocations, studioAdjustments, studioRetainerLedger |
| SaaS finance | planCatalogVersions, saasOrders, saasSubscriptions, saasPayments, saasLedger, entitlementOverrides |
| Time | timeEntries, runningTimers, timesheets, rateSnapshots, budgetSnapshots |
| Collaboration | notificationEvents, notificationRecipients, emailDeliveries, activityEvents, auditEvents |
| Operations | jobs, webhookEvents, webhookDeliveries, idempotencyRecords, usageCounters, rateLimitBuckets |
| Growth/support | supportTickets, feedbackSurveys, featureFlags, referrals, systemAnnouncements |

### 10.1 Ràng buộc schema và index

- Mọi entity tenant-owned có `workspaceId`, ID typed/validated, `createdAt`, `updatedAt`, actor khi cần; permission-sensitive entities có project/client scope. Actor lấy từ session, không lấy từ body.
- Không nhúng comments/activities/notifications/time entries tăng mãi trong project. MongoDB có document size limit; pagination và separate collections là bắt buộc.
- Compound index theo truy vấn: `(workspaceId, projectId, status, createdAt, _id)` hoặc tương đương, chỉ thêm khi có query thật. Đo query plan cho các trang chính.
- Unique tối thiểu: workspace slug; membership `(workspaceId,userId)`; version `(deliverableId,versionNumber)`; decision `(reviewCycleId,reviewerId,decisionKey)` theo model; provider payment ref; webhook event ref; operation idempotency key.
- Invitation token, session token, API key, reset/OTP/recovery token lưu hash; có expiry logic kiểm tra mỗi lần. TTL index dọn dẹp không thay thế kiểm tra hết hạn.
- Partial unique index với soft delete khi phù hợp. Mô tả rõ có được tái dùng email/slug/public ID không; tránh tái dùng slug/domain gây chiếm liên kết cũ.
- Lưu `asset_id` cùng `public_id`, cloud/product environment, resource/delivery type và provider version; không lưu secret URL dài hạn làm identity.
- Money records không hard delete trong luồng thông thường. Approval decision và ledger có retention riêng được chủ dự án duyệt.
- Optimistic locking bằng `revision`/`updatedAt` conditional hoặc atomic operation cho tài nguyên có concurrent updates.
- Khi transaction cần external side effect: commit trạng thái + outbox/job trước; gọi provider ngoài transaction; record/reconcile sau. Không giữ DB transaction chờ network provider.
- Index khởi tạo/migration chạy có version từ CLI hoặc bước deploy riêng, không mỗi request. Có dry run cho migration phá huỷ và backup đã thử.
- Hạn mức DB gồm index, metadata và audit. Có retention cho operational logs; không xoá finance/audit bắt buộc chỉ để dưới quota mà không policy.

### 10.2 Policy cache và search

Không cache public dữ liệu auth/tenant. Các query dựa membership thực tế; invalidate khi revoke. Search ban đầu dùng truy vấn/index MongoDB có giới hạn, không bắt buộc Atlas Search trả phí hoặc search toàn DB trong RAM. Search result, snippet, count và autocomplete đều cần cùng quyền đọc.

## 11. Cloudinary: thiết kế media riêng tư, upload và quota

### 11.1 Threat model tối thiểu

Khách có thể sửa request body, tự nhập `public_id`, copy signed URL, mở URL sau khi bị revoke, thử xem thumbnail của dự án khác, upload file quá lớn hoặc gửi fake finalize callback. Thiết kế phải nêu rõ kiểm soát nào ngăn được việc nào.

Không đồng nhất ba thứ: signed upload request, signed delivery URL và URL truy cập có expiry. Chữ ký delivery thông thường **không tự có thời hạn**; việc cấp URL sau auth không khiến URL đã phát hành tự biến mất khi revoke membership. `private` không mặc nhiên bảo vệ mọi derived asset; `authenticated` bảo vệ cả original và derived nhưng phải xác minh capability hiện tại của account.

### 11.2 Spike bắt buộc trước khi xây proofing

1. Tạo asset riêng tư bằng tài khoản free thật; thử đọc original và thumbnail bằng URL không có chữ ký từ phiên ẩn danh.
2. Kiểm tra `private_download_url` hoặc cơ chế chính thức tương đương có `expires_at` cho ảnh và video; kiểm tra private/authenticated asset type nào được hỗ trợ thực tế.
3. Test ảnh trong browser, video playback/seek và HTTP Range; phát quá thời gian URL rồi refresh, revoke quyền rồi xin URL mới.
4. Xác định preview xử lý trước có được bảo vệ không, khả năng URL hết hạn của mỗi rendition và chi phí delivery. Không tự chuyển asset sang public để làm player chạy.
5. Chọn TTL ngắn có cấu hình, ví dụ 5–15 phút cho access grant sau khi test, cùng refresh trước expiry. Đây là policy ứng dụng, không là hạn mức provider được khẳng định.
6. Nếu chỉ signed delivery lâu dài hoạt động trên free, ghi hạn chế: URL đã chia sẻ có thể tiếp tục dùng. Không đạt yêu cầu private strict/revocation thì đánh dấu launch blocker hoặc khóa chia sẻ nhạy cảm; không tuyên bố access thu hồi tức thì.
7. Người đã tải hoặc buffer nội dung có thể giữ bản sao; không cam kết DRM hoặc ngăn chụp màn hình. DoS/bandwidth abuse còn phụ thuộc khả năng provider.

### 11.3 Upload lifecycle

- `POST upload-intent`: auth + role + entitlement + quota → tạo intent opaque với workspace/project/deliverable, expected kind, policy version, bytes budget và expiry → server chọn `public_id`/asset folder/preset, không cho browser sửa quyền sở hữu.
- Client upload trực tiếp với signed params. Dùng preset allowlist MIME/format/file-size và transformations được kiểm chứng trên provider. Không có endpoint ký arbitrary params.
- `POST finalize`: xác minh intent còn hợp lệ, asset identity từ provider/callback signed, bytes/type/duration thật và folder metadata. Không tin remote URL do client đưa lên.
- Chỉ sau validation mới tạo version ready/publishable và settle usage reservation. Lỗi/over quota: quarantine/delete có retry, không cho xem như đã thành công.
- Orphan job chỉ xóa theo server-issued intent hết hạn và xác minh không có reference. Retry finalize phải trả cùng kết quả, không tăng usage hoặc version lần nữa.
- Chỉ cho video ngắn/size nhỏ trong pilot free, ví dụ policy ứng dụng ảnh 10 MB, video 50 MB, nhưng clamp về giới hạn provider thực tế. Đây là giá trị mặc định có thể đổi sau spike, không khẳng định hạn mức Cloudinary.
- Không dynamic-transform tùy ý từ query string; whitelist preset preview. Số rendition và watermark có giới hạn để không đốt credits.
- Download gate: authorize client + project + version + current entitlement + payment policy; sau đó mới cấp grant ngắn hạn. Không gửi URL original vào HTML khi đang khóa.
- Nếu ZIP không có giải pháp free an toàn, dùng manifest và download từng file; ghi rõ capability, không tạo nút ZIP lỗi hoặc ngốn RAM.

## 12. Backend/API và giao dịch

### 12.1 Contract chung

- Các nhóm route: `/api/auth/*`, `/api/workspaces/*`, `/api/projects/*`, `/api/requests/*`, `/api/media/upload-intents`, `/api/media/finalize`, `/api/media/:id/access`, `/api/review-cycles/*`, `/api/quotes/*`, `/api/studio-invoices/*`, `/api/saas-billing/*`, `/api/webhooks/:provider`, `/api/jobs/run`, `/api/admin/*`.
- Endpoint cụ thể có thể điều chỉnh theo App Router; Server Actions chia sẻ cùng service và policy, không bypass validation vì “được gọi từ UI của mình”.
- Request/response Zod schema hoặc equivalent; response chuẩn có `data`, `error.code`, `error.message`, `requestId` theo trường hợp. Không trả toàn bộ DB document.
- Cursor pagination có stable ordering `(createdAt,_id)` hoặc key phù hợp, page size cap; filter/sort allowlist, không nhận Mongo query JSON từ browser.
- Mã lỗi gồm `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `CONFLICT`, `VERSION_SUPERSEDED`, `QUOTA_EXCEEDED`, `FEATURE_UNAVAILABLE`, `PAYMENT_PENDING`, `RATE_LIMITED`, `PROVIDER_UNAVAILABLE`. Không leak cross-tenant existence.
- `Idempotency-Key` hoặc operation ID bắt buộc ở confirm payment, accept quote, finalize upload, approval, quota allocation và conversions. Scope key với actor/tenant/action; key trùng nhưng body khác phải conflict.
- CSRF/origin checks cho mutation dùng cookie, auth library primitives, bảo vệ admin endpoints và jobs bằng quyền/secret riêng. Public scoped links chỉ có quyền đã định nghĩa, không trở thành session owner.
- Session revocation và membership status được kiểm tra tại hành động quan trọng, không chỉ lúc load layout.

### 12.2 Jobs và độ tin cậy

MongoDB job queue có `type`, `payloadRef`, `workspaceId`, `status`, `runAt`, `attempt`, `maxAttempts`, `lockedUntil`, `leaseOwner`, `dedupeKey`, `lastErrorCode`. Payload tránh nhúng secret hoặc văn bản nhạy cảm dài.

Claim job bằng atomic conditional update; lease cho phép phục hồi khi process chết; exponential backoff + jitter + max attempts. Không dùng promise fire-and-forget sau response như bảo đảm gửi email/ghi sổ. Không hứa exactly-once cho external side effects nếu provider không có idempotency; dùng at-least-once + dedupe và nêu phần có thể gửi trùng khi crash.

Scheduled automation trên free host có thể bị chậm khi host ngủ. Có nút chạy/replay admin và CLI; cron ngoài cần cấu hình được chủ dự án biết, quota kiểm tra và endpoint bảo vệ. Không giả cron 24/7 khi chưa có runner. Notification in-app cốt lõi được ghi cùng domain event, không phụ thuộc email để người dùng nhận biết.

## 13. Thiết kế UI/UX: đẹp, có cá tính và dùng được

### 13.1 Hướng thiết kế

Định hướng: công cụ làm việc cho studio sáng tạo, tinh gọn, rõ chữ, nhiều khoảng thở; bản thân artwork là điểm nổi bật. Nền trung tính, một màu accent, typography có cấp bậc. Có thể chọn tông indigo/teal; quyết định bằng token và contrast, không rải màu tùy ý.

Không dùng các con số khách hàng giả, đánh giá giả, logo thương hiệu chưa xin phép hoặc “AI powered” ở mọi nơi. Demo có dữ liệu tổng hợp được ghi nhãn. Tất cả button/filter/menu đều có tác dụng hoặc disabled với lý do; không render tính năng giả để trang trông đầy.

### 13.2 Bố cục theo vai trò

- **Studio:** sidebar workspace switcher, dashboard, requests, projects, clients, media, finance, reports, settings; topbar search, quick create, notifications, profile.
- **Client:** ít mục hơn: tổng quan, dự án, việc cần duyệt, file, thanh toán theo quyền. Trọng tâm là “tôi cần làm gì tiếp theo”.
- **Review:** artwork/player ở trung tâm, toolbar gọn, version selector dễ thấy, feedback panel, trạng thái duyệt và CTA có xác nhận.
- **Platform admin:** app section riêng, billing reconciliation, tenant status, jobs, usage, audit; không trộn với settings studio.
- **Mobile:** drawer thay sidebar, review canvas/player đủ lớn, comment sheet và nút hành động chạm được; không ép bảng desktop co nhỏ.

### 13.3 Danh sách màn hình phải thiết kế và triển khai theo module

Public: landing, features, use cases, pricing, demo, contact, help, blog/changelog, legal, login, signup, invitation accept, expired/revoked link, forbidden/not found.

Onboarding: profile, workspace, industry/template, first client, first project, integration capability, checklist hoàn thành.

Studio: dashboard, inbox, request detail/brief, client list/detail, project list/create/detail, task board/list/calendar, milestone, deliverable, media library, image review, video review, version compare, approval history, change request, notifications, search.

Finance studio: quotes list/editor/preview/acceptance, invoices list/detail, payment instructions, pending reconciliation, receivables, adjustments/refunds, time entries/timesheets, retainer/credits, profitability report.

Client portal: home, project overview, submit request, review image/video, approval confirmation, quote accept, invoice detail, payment evidence submission, files/handover và profile.

Workspace settings: general, team/invites/groups, roles, client access, branding, templates/forms/services, billing SaaS, usage, notification/email, integrations/webhooks/API keys, audit, data export/retention/close workspace.

Platform admin: overview, workspaces, users metadata, SaaS orders/payments, plan catalog, subscription/entitlements, provider health/usage, jobs/dead letters, support access, feature flags, abuse, audit.

### 13.4 Trạng thái và accessibility

Mỗi màn hình phải có: initial loading, empty lần đầu với next action, filtered empty, inline validation, permission denied, quota reached, provider outage, retry và success. Mutation có pending/disable phù hợp; optimistic update có rollback. Destructive action có xác nhận với tên tài nguyên; thao tác nhỏ reversible ưu tiên undo.

Keyboard/focus/labels, ARIA khi cần, screen-reader alternative cho annotation, contrast WCAG AA mục tiêu, reduced motion, không dùng màu làm tín hiệu duy nhất. Không ép người dùng biết thuật ngữ workspace/entitlement/provider để hoàn thành công việc; câu chữ UI theo nhiệm vụ.

## 14. Đóng gói gói bán và economics

Không cần giá thị trường giả định để code billing. Tạo plan catalog configurable và fixture demo; khi cần giá để demo, dùng nhãn “giá thử nghiệm”, không deploy như giá đã được chủ dự án phê duyệt.

| Gói định hướng | Ai dùng | Khả năng đóng gói |
|---|---|---|
| Free/Demo | Khám phá sản phẩm | Quota nhỏ, số dự án/seat/storage hạn chế, giới hạn video, dữ liệu demo riêng |
| Solo | Freelancer có khách đều | Image proofing, approval history, revision tracking, branding cơ bản, quote/invoice thủ công |
| Studio | Nhóm làm việc nhỏ | Video proofing, nhóm/phân quyền, templates, workload/time/retainer, reporting, white-label theo capability |
| Agency | Nhóm có quy trình phức tạp | Multi-approver, automation/webhooks, custom roles/domain, support và hạn mức cao hơn khi vận hành cho phép |

Không bán “unlimited video/storage/AI” trên tài khoản free dùng chung. Tạo `pricing policy` có version: seat nào tính phí, archived project có tính không, client contact có tính seat không, active request là gì, storage tính original/derived thế nào, ngày reset theo UTC hay billing anniversary.

Thiết kế cost worksheet tối thiểu: revenue received, gateway fees, hosting, DB, media storage + delivery + transformations, email, AI, support time và buffer. Cost chỉ estimate khi thiếu data; provider cost toàn tài khoản không luôn phân bổ chính xác từng tenant. Dashboard hiển thị mức độ tin cậy và thời điểm đồng bộ.

Doanh thu định kỳ cần việc gia hạn thật và retention. Tracking acquisition/activation/churn có định nghĩa rõ; không gọi tổng order chưa trả tiền là revenue, không gọi trial là paying customer. Nâng gói chỉ sau positive payment confirmation hoặc admin override có lý do/expiry.

## 15. Kế hoạch triển khai theo giai đoạn

### Giai đoạn 0 — Khảo sát khả thi và nền móng

Đọc repository/instructions, ghi assumptions, chọn versions ổn định, kiểm tra provider docs và quyền commercial hiện tại. Tạo FEATURE_MATRIX chứa toàn bộ ID; kiểm tra media privacy/expiry/video Range trên free; kiểm tra MongoDB transaction/pool/index; build Next.js tối thiểu và cấu hình Render. Nếu chưa có tài khoản/secrets, viết spike scripts và đánh dấu chưa chạy, không bịa kết quả.

Kết quả: skeleton chạy, docs, schema/index migration, .env.example, CI, threat model và các blocker cụ thể. Tiếp tục ngay lát cắt tiếp theo, không chỉ giao một bản kế hoạch.

### Giai đoạn 1 — Multi-tenant và cổng khách

Auth, workspace, roles, clients, invites, projects, client portal, dashboard, server authorization. Có ít nhất hai studio trong seed; integration test chứng minh chống truy cập chéo.

### Giai đoạn 2 — Media và review ảnh xuyên suốt

Signed upload + finalize + quota + private access, immutable versions, pin/thread/internal visibility, review cycle/approval và evidence. Đây là lát cắt demo bán hàng đầu tiên nhưng chưa tuyên bố đầy đủ sản phẩm.

### Giai đoạn 3 — Thu tiền SaaS thủ công và vận hành P0

Plan catalog, entitlement enforcement, payment order, platform admin reconciliation, usage, audit, backup/restore baseline, UI states, deployment free demo. Tất cả P0 phải được đối chiếu, không chỉ các module nêu ở đoạn này.

### Giai đoạn 4 — Video và kiểm soát phạm vi

Video upload/player, timestamp/range/frame annotations, protected playback/expiry, version compare, multi-reviewer, revision rounds, change requests và approval export. Đo chi phí media để quyết định hạn mức.

### Giai đoạn 5 — Thương mại của studio

Quote/agreement, deposits/milestones, studio invoices/payments, partial allocations, handover payment gate, adjustments/refunds, financial visibility. Tách hoàn toàn SaaS billing và studio finance.

### Giai đoạn 6 — Năng suất và trải nghiệm trả phí

Form/project templates, advanced work views, branding, time/timesheets, retainer/credits, reports, i18n, notification/email queue, customer support và admin operations.

### Giai đoạn 7 — Tự động hóa và tích hợp

Automation engine bounded, API keys, inbound/outbound webhooks, scheduled reports, payment provider adapters, custom domain, integration adapters; thực hiện phần không bị giới hạn ngoại vi. Các phần thiếu tài khoản provider ghi blocked_external, có test contract/sandbox nếu được.

### Giai đoạn 8 — AI, hardening và phát hành

AI opt-in có cost cap nếu được cấu hình, data portability, final security/concurrency/payment/media tests, restore drill, performance checks, release checklist và tài liệu vận hành. Rà soát mọi ID P0/P1/P2; mọi item chưa verified phải nêu rõ lý do.

Không cần mỗi giai đoạn là một cuộc chat; làm liên tục trong giới hạn công cụ/context, checkpoint vào repo. Không tạo một commit khổng lồ không thể review. Không tự push/publish hoặc bật thanh toán live khi chủ dự án chưa cho phép hành động đó.

## 16. Kiểm thử phải chứng minh nghiệp vụ, không chỉ mirror implementation

Unit test với Vitest hoặc công cụ tương đương; integration tests dùng DB test tách biệt/replica set khi cần transaction; E2E Playwright trên local hoặc staging có quyền. Test không bao giờ ghi vào DB production hoặc gửi tiền/email thật. Không viết hàng trăm test vô nghĩa cho getter/component tĩnh; ưu tiên rủi ro thật dưới đây.

| Mã | Tình huống | Kết quả bắt buộc |
|---|---|---|
| T01 | User studio A thử IDs project/file/comment/invoice studio B | Denied, không có payload, snippet, counts hoặc signed URL bị lộ |
| T02 | Client gọi trực tiếp endpoint internal notes/cost/margin | Bị chặn server-side |
| T03 | Invite hết hạn/revoke, token dùng lại, email không khớp | Không join; không dựa vào TTL cleanup |
| T04 | Upload finalize giả public_id/bytes/type/asset tenant khác | Reject, không tạo version hoặc tăng quota sai |
| T05 | Hai upload/reserve đồng thời sát quota | Không vượt app reservation; đối soát provider bytes thật |
| T06 | Mở original/thumbnail/video chưa đăng nhập hoặc URL không ký | Không lộ nội dung private |
| T07 | URL media hết hạn, seek video sau expiry, revoke rồi xin URL mới | Expiry/refresh đúng; không cấp grant mới; ghi limitation với buffer đã tải |
| T08 | Hai lần finalize cùng upload do retry | Một version, một usage settlement |
| T09 | V2 được publish khi khách đang approve V1 | Reject stale theo policy, không duyệt nhầm V2 |
| T10 | Hai người approve đồng thời và multi-approver all | Một aggregate kết quả đúng, không mất decision |
| T11 | Request changes double-click/retry | Một revision round |
| T12 | Pin ảnh khi resize/zoom/mobile và video letterbox | Annotation đúng vị trí/version/timestamp |
| T13 | Tạo task từ feedback nội bộ, client mở search/export/email | Không lộ feedback/task nội bộ |
| T14 | Confirm manual SaaS payment hai lần, crash giữa ledger/entitlement | Chỉ cấp quyền một lần, reconcile phục hồi được |
| T15 | Sửa amount/plan/paid/role trong request từ browser | Server từ chối hoặc bỏ field; nguồn sự thật không đổi |
| T16 | Webhook sai chữ ký/trùng/đảo thứ tự/sai currency | Không cấp quyền sai; event hợp lệ idempotent |
| T17 | Hai partial payments/refunds đồng thời | Tổng/remaining chính xác, không hoàn quá tiền |
| T18 | Studio owner thử confirm SaaS payment qua admin API | Denied trừ có platform role độc lập |
| T19 | Payment chưa confirmed nhưng gọi original download API | Không cấp original URL; UI lock không phải lớp bảo vệ duy nhất |
| T20 | Downgrade khi vượt quota | Dữ liệu giữ nguyên, read/export theo policy, chặn tạo mới phù hợp |
| T21 | Đổi membership rồi mở lại tab cũ/cache/search | Không đọc tiếp nội dung mất quyền từ API/cache mới |
| T22 | Host chết khi job chạy, lease hết hạn rồi replay | Reclaim được, side effects dedupe theo khả năng provider |
| T23 | SSRF webhook/remote import tới localhost, metadata IP, redirect nội bộ | Bị chặn cả URL ban đầu và redirect |
| T24 | Payload XSS/NoSQL injection/CSV formula | Không thực thi script/query injection/formula nguy hiểm |
| T25 | Quote accepted sau đó đổi template/rate/client billing info | Snapshot đã chấp thuận/phát hành không bị sửa |
| T26 | Backup→restore vào sandbox | Khôi phục scope, version/approval/ledger đúng; media manifest đối chiếu |
| T27 | Provider/email chưa cấu hình hoặc hết quota | Pending/disabled/error thật; không báo gửi/thu tiền/upload thành công giả |
| T28 | Luồng owner→client→feedback→approve→paid handover trên mobile | Chạy được với dữ liệu thật test, không click vào dead end |
| T29 | Timer hai tab, credit spend hai request đồng thời | Không chạy/tiêu trùng, ledger balance đúng |
| T30 | Logs/build/client bundle/analytics | Không có DB URI, API secret, token, private signed URL hay nội dung khách |

Nếu chưa chạy được test do thiếu service hoặc môi trường, ghi chính xác `not run` và lý do. Không ghi “all tests pass” khi chỉ build thành công. Mọi sửa sau failure phải rerun kiểm tra liên quan.

## 17. Deploy miễn phí: các bước và cấu hình phải bàn giao

1. Tạo MongoDB Atlas Free, DB user quyền tối thiểu, password không commit. Network access theo khả năng host; nếu phải mở IP rộng do free host không có fixed egress, ghi tradeoff và bảo vệ credentials/TLS, không gọi đó là private network.
2. Tạo Cloudinary environment, signed upload configuration và private delivery đã kiểm chứng. API secret chỉ ở Node server. Không tạo preset unsigned public cho media khách hàng.
3. Cấu hình OAuth callback theo hostname thực tế và URL local/staging riêng; session secret mạnh, cookie secure trên HTTPS, trusted host policy rõ.
4. Push code vào GitLab khi được chủ dự án cho phép; build trên CI theo quota. Test secrets lấy từ protected/masked variables, không commit fixture chứa credentials.
5. Render Web Service Node: install từ lockfile, build Next.js, start lắng nghe `0.0.0.0` và `PORT`; có Node engine version, health endpoint nhẹ. Một service chạy cả FE/BE để tránh nhân đôi tài nguyên và CORS không cần thiết.
6. Production build có thể cần nhiều RAM hơn runtime. Nếu free build bị giới hạn, dùng build artifact/container pipeline có quota phù hợp sau khi kiểm chứng; không hứa chắc build được mọi bundle trên 512 MB. Không tự nâng gói.
7. Reuse DB connection pool nhỏ có giới hạn theo Atlas account; handle reconnect/timeouts; không tạo MongoClient mỗi request. Chọn region gần nhau khi có thể.
8. Media đi browser↔Cloudinary; MongoDB chỉ metadata. Không lưu uploads trong `/public/uploads`, filesystem local hoặc Git repo.
9. Email baseline có notification/invite link thay thế. Nếu dùng Resend thật, sender/domain được xác minh và quota cấu hình; on-screen “đã gửi” chỉ khi provider chấp nhận.
10. Jobs có CLI/admin runner; cron ngoài nếu có cần lệnh setup, secret, quota và độ trễ đã công khai. Không dùng ping liên tục để né sleep.
11. Deploy Vercel Hobby tùy chọn cho demo phi thương mại, không ghi đó là tuyến mở bán free. App phải portable Node.js để nâng/chuyển host sau.
12. Ghi rõ free-host cold start, dữ liệu demo, phần đã test và phần chưa xác minh. Không có claim uptime, unlimited storage hoặc transaction-free mà không nguồn.

### 17.1 Biến môi trường tối thiểu

Tên biến có thể điều chỉnh theo auth library, nhưng `.env.example` phải giải thích: `NODE_ENV`, `APP_URL`, `MONGODB_URI`, `MONGODB_DB_NAME`, auth/session secret và OAuth client credentials, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, upload policy/preset name, media grant TTL, `EMAIL_PROVIDER`, email API key/sender nếu dùng, `JOBS_RUNNER_SECRET`, feature flags provider, `PAYMENT_PROVIDER`, webhook secret nếu bật, AI provider/model/key/cap nếu bật.

Không cho biến DB/cloud secret có prefix `NEXT_PUBLIC_`. `APP_URL` và các public identifiers chỉ public khi thực sự cần. Validate env ở startup; optional provider thiếu thì feature tương ứng unavailable, không làm core app chết không lý do. Không tạo một admin backdoor bằng secret URL cố định.

### 17.2 Khi nào cần nâng hạ tầng

Khi nhận khách trả tiền cần availability ổn định, dữ liệu private cần delivery mà free không đáp ứng, quota provider gần cạn, build/runtime RAM không đủ, backup retention cần dài hơn, email/domain hoặc payment provider yêu cầu phí. Ghi số liệu/ngưỡng thực tế và lựa chọn nâng cấp. Hệ thống có thể bắt đầu free nhưng không được biến ràng buộc này thành lời hứa vận hành thương mại miễn phí mãi mãi.

## 18. Dữ liệu demo và trải nghiệm nghiệm thu

Seed ít nhất hai studio độc lập; mỗi studio có owner/member/client khác nhau; một user có hai workspace; một client có nhiều project nhưng không xem project khác. Dự án demo có brief, v1 có feedback, v2 pending approval, một bản đã approved, một change request, quote accepted, invoice partial paid, SaaS order pending, subscription gần hết hạn, upload failed và job retry.

Media mẫu do chủ dự án cung cấp hoặc tài nguyên có quyền sử dụng, nhỏ để không đốt quota; không dùng ảnh/video riêng tư từ mạng. Auth seed không tạo mật khẩu mặc định biết sẵn ở production; admin bootstrap qua CLI một lần có xác nhận và hướng dẫn revoke. Demo public có session và quota tách biệt, reset không tác động dữ liệu thật.

## 19. Definition of Done và điều kiện được tuyên bố hoàn thành

Một tính năng `verified` cần đủ: UI thực sự gọi nghiệp vụ → validation/auth/authorization đúng → DB/persistence đúng → loading/empty/error/success → audit khi cần → acceptance scenario được kiểm tra → traceability trong FEATURE_MATRIX. Không chỉ có component, schema hoặc screenshot.

Điều kiện trước bản demo công khai: P0 verified hoặc blocker được công khai; các luồng client không gặp action chết; không leak tenant/media/secrets; không có payment giả; deploy và limitations được ghi đúng.

Điều kiện trước mở bán: chủ dự án duyệt pricing/terms và hành động publish/enable live; hạ tầng có quyền commercial phù hợp, mức độ tin cậy được chấp nhận; private media spike đạt; money/approval/concurrency tests đạt; backup restore đã thử; support/refund/suspension/export hoạt động; các claim marketing phản ánh capability đã verified.

Không được tuyên bố “đã làm hết” nếu FEATURE_MATRIX còn `not_started`, `implemented_unverified` hoặc `blocked_external`. Báo cáo riêng những phần code xong nhưng thiếu tài khoản, thiếu merchant approval hoặc chưa chạy test. Nếu hết context, checkpoint và nêu câu lệnh tiếp tục; không đổi phạm vi để kết thúc đẹp.

## 20. Định dạng phản hồi của Claude sau mỗi lát cắt

Trả lời ngắn, bằng tiếng Việt, theo thứ tự:

1. **Kết quả chạy được:** mô tả trải nghiệm người dùng và các ID đã hoàn thành.
2. **Thay đổi:** file/module chính và quyết định đáng chú ý.
3. **Kiểm chứng:** lệnh và kết quả thật; phân biệt pass/fail/not run.
4. **Phần còn thiếu:** ID, blocker, giới hạn free/capability thật; không che thông tin.
5. **Tiếp theo:** lát cắt ưu tiên tiếp theo; cập nhật STATUS để phiên mới tiếp tục.

**Bắt đầu ngay bằng Giai đoạn 0, sau đó triển khai luồng auth → workspace → project → client portal đầu tiên chạy được. Duy trì danh mục đầy đủ; không dừng ở một bản kế hoạch.**

---



## 21. Kết quả rà soát toàn bộ đặc tả và định vị nâng cấp

### 21.1 Điều đã đọc và giới hạn của đánh giá

Đã rà soát toàn bộ file gốc 937 dòng, 266 ID, 23 module, 20 phần và các phụ lục. Đây là audit **đặc tả**. Không có source repository của ClientSpace được cung cấp trong lượt này, nên mọi nhận định “thiếu” phía dưới là thiếu trong mô tả/hành vi được đặc tả, không là kết luận code đang lỗi hoặc chưa triển khai.

Các sản phẩm chính thức được đối chiếu ngày 01/12/2026: ManyRequests, Frame.io, Filestage, Scoro, Productive và Ziflow. Đây là khảo sát có phạm vi, không chứng minh đã nắm toàn bộ thị trường, nhu cầu Việt Nam hoặc một ý tưởng là độc quyền toàn cầu. Không viết claim “đầu tiên/duy nhất/đột phá đã được chứng minh”.

### 21.2 Những khả năng đã phổ biến và hướng ClientSpace nên kiểm chứng

| Nguồn chính thức | Khả năng được mô tả tại thời điểm khảo sát | Hàm ý cho ClientSpace |
|---|---|---|
| ManyRequests — https://manyrequests.com/features | Portal, requests, proofing, billing, time/reporting và kết nối AI | Đủ CRUD, portal và AI chat là nền sản phẩm; cần bằng chứng giá trị riêng cho khách mục tiêu |
| Frame.io — https://frame.io/features/review-and-approval | Anchored feedback, version review và workflow của creative assets | Góp ý theo vị trí/timestamp và version là kỳ vọng cơ bản của khách dùng proofing |
| Filestage — https://help.filestage.io/en/articles/9465074-how-to-get-started-with-review-agents | Review Agents kiểm tra như logo, thuật ngữ và lỗi chữ | “Thêm AI kiểm tra thiết kế” chưa đủ để tạo lý do chuyển công cụ |
| Scoro — https://support.scoro.com/hc/en-us/articles/49603465617421-Change-Request-Log-app | Ghi nhận scope/timeline/budget impact và sign-off của change request | Theo dõi phát sinh đã tồn tại; cần luồng chốt phương án dễ dùng và gắn được vào creative proof |
| Productive — https://help.productive.io/en/articles/10295980-the-scenario-builder-general-overview | Mô phỏng các phương án budget/deal, cost/profit và resource | Simulation là một công cụ hữu ích đã có; ClientSpace nên thử đóng gói nó sát quyết định review của khách |
| Ziflow — https://www.ziflow.com/reviewai | Checklist AI; trang được mở đánh dấu change verification và brand standards là coming soon | Tình trạng released/roadmap phải phân biệt; không lấy roadmap làm tính năng đã bán, cũng không coi đó là khoảng trống độc quyền |

**Giả thuyết khác biệt cần thử:** studio thiết kế/dựng video nhỏ có thể trả tiền cho một luồng xuyên suốt, tiếng Việt rõ ràng, trong đó phản hồi của khách trở thành quyết định có căn cứ, chốt được tác động tới phạm vi/giá/lịch và kiểm tra lại ở bản bàn giao. Lợi thế có thể nằm ở quy trình, khả năng dùng được trên điện thoại và chi phí vận hành phù hợp; cần người dùng thật xác nhận.

### 21.3 Ma trận rà soát 23 nhóm gốc

| Module gốc | Đánh giá đặc tả | Bổ sung/mở rộng cụ thể |
|---|---|---|
| WEB | Có conversion, pricing, SEO; thiếu câu chuyện demo chứng minh giá trị | EXP-01..04, DXM-07: đo activation thật và demo chuỗi quyết định |
| AUTH | Nền quyền/session tốt; guest cần trải nghiệm gọn có scope | UXP-03, GOV-02: quyền trên packet và xác minh tại hành động |
| TEN | Có workspace/roles; quyền chốt theo vấn đề còn mỏng | CNS-04, GOV-02: delegation theo topic/thời hạn, không thêm role toàn cục |
| CLI | Có portal/brand kit; hành động của khách còn trải rộng | UXP-01..02, MEM-01: decision inbox và preference có nguồn |
| REQ | Có form và scope intake; chưa formalize acceptance criteria thành entity | DGR-01..02, SCP-01: yêu cầu có ID, baseline và delta |
| PRJ | Có tasks/milestones/dependencies; thiếu lý do quyết định tác động task | DGR-03..05, CAM-02..03: edges typed và impact review |
| MED | Upload/privacy/quota khá rõ; chưa có release manifest/rights | REL-01..03, CAM-07: hồ sơ giao và rendition có policy riêng |
| VER | Có bất biến/version compare; thiếu chứng cứ từng yêu cầu sửa | DIF-01..02, DIF-06: response matrix và regression |
| IMG | Góp ý có vị trí; thiếu consolidated actionable feedback | CNS-01..07, DIF-01: phản hồi → quyết định → evidence |
| VID | Có timestamp/range; thiếu giới hạn tuyên bố kiểm tra AI/lấy mẫu | DIF-07..08, UXP-04: coverage và feedback voice có consent |
| APR | Có reviewer và revision; thiếu topic conflict và approval dependency | CNS-04..07, DGR-05, REL-03: người chốt/needs_reconfirmation |
| COM | Có notifications/email; chưa tách curation khỏi tự động nhắc | UXP-01/06, CNS-07: nhắc đúng người khi có packet sẵn sàng |
| QUO | Có quote/agreement; thiếu phương án thương lượng có tradeoff | SCP-02..05, SIM-03: proposal có căn cứ trước acceptance |
| INV | Ledger/payment gate tốt; cần gắn gate với release cụ thể | REL-03..04, SCP-05: đủ điều kiện cho đúng bundle |
| BIL | Entitlements/payment nền tốt; cần đo pricing/value và cost-to-serve | EXP-05..08: thử catalog có version và unit economics |
| TIM | Có estimate/actual; thiếu khoảng estimate và data quality | SIM-01..02/06..07: explainable scenario, không giả dự báo |
| REP | Có báo cáo tổng; thiếu definitions cho decision/out-of-scope outcomes | EXP-01..04/06: metrics có nguồn và sample size |
| BRD | Có branding/i18n; thiếu bộ nhớ quyết định có rule ownership | MEM-01..06, DXM-01: rule theo context, design tokens |
| AUT | Có jobs/webhooks; cần event consistency và replay an toàn | GOV-01..07: journal/outbox/read model không lặp external side effects |
| AIX | Có summary/task draft; thiếu provenance/evaluation cho nhận định AI | DGR-07, CNS-03, DIF-04/08, MEM-08: citations/abstain/human confirmation |
| ADM | Có support/audit; cần trace command và replay có consent | GOV-05/07: sandbox và trace theo operation id |
| SEC | Quyền/tiền khá nghiêm; cần chống projection/AI/graph leak | DGR-08, GOV-02..06, các test V2 |
| OPS | Có deploy/restore; cần migration model và các giới hạn compute nặng | GOV-08, CAM-07, DXM-08, phần 28–29 |

Không chỉ thêm tính năng: việc kết nối entities, invariant và trải nghiệm qua các module là phần nâng cấp chính. Các rule trong phần 9 tiếp tục là nền an toàn cho những liên kết mới.

## 22. Các trải nghiệm chủ lực để tạo lý do trả tiền

### 22.1 Yêu cầu nào cũng có câu trả lời “đã thống nhất ở đâu?”

Một requirement gắn với brief, decision, version và release. Khách hỏi “Tại sao logo lại màu này?” thì xem được quyết định đã xác nhận, lý do, người có quyền chốt và phiên bản áp dụng. Chọn một node mở đúng bằng chứng được phép đọc. Graph chỉ là cách xem; table và timeline phải dùng được trên mobile.

**Delta so bản cũ:** activity timeline được mở rộng thành quan hệ có cấu trúc và snapshot. Không dùng một đống comment rồi để AI tự dựng lịch sử “hai bên đã đồng ý”. Lợi ích trả phí cần thử: ít tìm lại thông tin và ít làm lại vì hiểu sai yêu cầu.

### 22.2 Khách đổi yêu cầu → có phương án để chốt ngay

Ví dụ demo tổng hợp: baseline gồm một video 30 giây bản ngang. Khách yêu cầu thêm bản dọc, vuông và đổi đoạn kết. Studio đánh dấu delta, nhập effort 4–6 giờ và đề xuất giá/lịch; đây là estimate của studio, không do hệ thống biết chính xác.

| Phương án minh họa | Đầu ra | Giá/lịch |
|---|---|---|
| A — Ưu tiên lịch | Giữ deadline, chỉ thêm bản dọc và giữ phần kết đã duyệt | Studio nhập mức phí và kiểm tra capacity trước khi gửi |
| B — Ưu tiên ngân sách | Chọn một đầu ra bổ sung, đổi một hạng mục tương đương | Hiển thị phần nào được thay/loại, cần khách chấp thuận |
| C — Thực hiện toàn bộ | Thêm các đầu ra và phần kết mới | Studio đề xuất phí và deadline mới có assumptions |

Khách chọn phương án → approver xác nhận → baseline revision mới → task/change request/invoice draft được tạo đúng một lần. Nếu effort/rate/baseline đổi trong lúc khách mở link, hệ thống yêu cầu rà lại và không chốt trên dữ liệu cũ.

**Delta:** đi từ APR-09 dạng record tới thương lượng cụ thể, có bằng chứng và tác động. Dùng manual inputs và deterministic rules trước; AI chỉ gợi ý delta/wording sau.

### 22.3 Gom các ý kiến mâu thuẫn thành một quyết định sản xuất

Marketing muốn logo lớn; brand lead muốn nhỏ. ClientSpace giữ cả hai phản hồi, nhóm thành issue, chỉ định người chốt, trình bày A/B và lý do. Người đó xác nhận kết quả; studio nhận consolidated feedback để thực hiện. Comment của người khác không bị biến thành quyết định chỉ vì họ là người nhắn cuối.

**Delta:** multi-approver không còn chỉ là đếm đủ người. Có quyền quyết định theo vấn đề, giải quyết xung đột và tạo packet mà nhân viên thực hiện có thể tin cậy. Không yêu cầu AI để chạy; flag conflict bằng tay là khả năng baseline.

### 22.4 Bản mới phải chỉ ra sửa gì và còn gì chưa được kiểm tra

Mỗi phiên bản có response matrix: feedback → trạng thái người làm khai báo → vị trí/thời điểm làm bằng chứng → kết quả người review xác nhận. Nếu có pixel diff/OCR, nó hỗ trợ phát hiện thay đổi và kiểm tra rule; hệ thống không gắn “AI đã xác minh đúng” chỉ vì ảnh khác pixel.

Ví dụ: feedback là đổi số hotline. Text mong muốn do khách chốt; designer đánh evidence vùng chữ; người review xem đúng vùng và confirm. AI/OCR có thể đề xuất nhưng không tự approve hoặc kích hoạt thu tiền. Checklist của các requirement đã duyệt trước đó được kiểm tra hồi quy trên version mới.

**Delta:** version comparison được nối tới từng nghĩa vụ cụ thể và kết quả kiểm tra. Khi đối thủ có tính năng tương tự hoặc roadmap, định vị theo mức thuận tiện/độ tin cậy thực tế của luồng mình, không tuyên bố độc quyền.

### 22.5 Xem hệ quả của thay đổi trước khi nhận việc

Chủ studio thử kịch bản “thêm hai định dạng, thêm reviewer, đổi deadline”. Hệ thống tính theo hours range, rates, lịch làm và dependency đã nhập, cho xem chi phí/lợi nhuận ước tính và chỗ thiếu dữ liệu. Màn hình gửi khách chỉ có đầu ra, giá bán và lịch đề xuất.

Khoảng low/high là khoảng theo giả định, không là P90/P95. Muốn dùng dự báo thống kê cần dataset đủ, phương pháp calibration và đánh giá ngoài mẫu. Khi chưa đủ lịch sử, giá trị unknown/manual tốt hơn một biểu đồ chắc chắn giả.

**Delta:** TIM/REP được dùng trước quyết định review và change request. Không tự ghi booking, đổi deadline hoặc cam kết thay studio trong lúc preview.

### 22.6 Mỗi khách có bộ nhớ thương hiệu do họ kiểm soát

“Logo không nằm trên nền đỏ” trở thành rule khi brand owner xác nhận, có source và effective date. Một câu góp ý thử concept không tự trở thành luật toàn thương hiệu. Project có thể có exception, cần người duyệt và ngày hết hạn. Khi rule đổi, hệ thống lập danh sách phần việc đang chạy cần kiểm tra lại.

**Delta:** brand kit tĩnh được nối tới decision history và acceptance criteria. Lợi thế tích luỹ từ các quyết định có quyền dùng và chất lượng tốt; không gom dữ liệu khách để huấn luyện chéo tenant hoặc khoe có moat từ ngày đầu.

### 22.7 Bàn giao có hồ sơ cho từng gói đầu ra

Release room hiển thị đúng file, version, requirement đã duyệt, trạng thái thanh toán liên quan và metadata quyền sử dụng khách đã khai báo. Checklist pass/fail/unknown rõ ràng. Khách xác nhận nhận gói; bản bị thay thế hiện superseded và dẫn tới bản current có quyền.

**Delta:** payment gate được đặt vào bundle cụ thể với source/rights/readiness, không chỉ khóa một nút tải. “Đã phát link” khác “đã tải đủ”; checksum/digest giúp đối chiếu theo trust model đã giải thích, không bảo đảm chống giả mạo tuyệt đối hoặc thu hồi bản đã tải.

### 22.8 Một chiến dịch, nhiều đầu ra, thấy ngay chỗ còn vướng

Một bộ thiết kế có 3 kích thước × 2 ngôn ngữ. Mỗi cell có version/approval riêng. Thay câu slogan chung → impact map chỉ ra các cell cần review; người phụ trách quyết định mở lại hoặc giữ bản đã freeze theo policy. Không biến một approval thành approval cả chiến dịch.

**Delta:** project/task trở thành ma trận đầu ra có quan hệ. Cơ chế dependency và release vẫn dùng graph có scope; không cần graph database mới, không tự tạo hàng loạt video trên free.

### 22.9 Khách mở điện thoại là biết cần chốt điều gì

Decision inbox gom việc của đúng người, packet có context ngắn, nội dung thay đổi và phương án rõ. Reviewer đọc/xem, góp ý hoặc chốt trong luồng ít bước. “Hoàn thành một quyết định đơn giản trong khoảng 60 giây” là mục tiêu usability để đo, không là SLA hay lời hứa mọi dự án.

Voice feedback có consent/transcript edit là mở rộng; phiên bản text làm được core ngay. TOTP/session/email verification/scoped guest theo policy giúp giảm friction nhưng không hạ quyền hoặc biến forward link thành quyền admin.

## 23. Danh mục yêu cầu bổ sung V2

**Cách hiểu:** `Core` là có thể thiết kế bằng dữ liệu nhập tay/quy tắc và code ứng dụng; không đồng nghĩa đủ tài nguyên free ở mọi quy mô. `Assist` là khả năng gợi ý/kiểm tra hỗ trợ, có thể cần AI/OCR hoặc xử lý media; khi provider/capability chưa có thì blocked_external hoặc not_started đúng thực tế. Không tự fake kết quả để lấp trạng thái.

Các ID V2 là yêu cầu mới hoặc hành vi mở rộng rõ ràng, không phải 96 sản phẩm riêng. Những yêu cầu có extends tương ứng phải triển khai chung service với bản gốc để tránh hai hệ thống scope/billing/approval cạnh tranh.

### DGR — Sổ yêu cầu và quyết định có liên kết

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| DGR-01 | P1 | Core | Yêu cầu có định danh và tiêu chí kiểm tra | Mỗi requirement có owner, acceptance criteria, nguồn, visibility và revision; câu mô tả mơ hồ được đánh dấu cần làm rõ, không tự coi là kiểm tra được. |
| DGR-02 | P1 | Core | Scope baseline được hai bên xác nhận | Snapshot deliverable, format, quantity, language, license, revision policy và deadline; chỉ bản được chấp thuận mới là baseline active. |
| DGR-03 | P1 | Core | Liên kết yêu cầu–quyết định–phiên bản–bàn giao | Edge typed theo tenant/project; kiểm tra source/target tồn tại và quyền đọc; màn hình truy xuất được chuỗi bằng chứng hai chiều. |
| DGR-04 | P1 | Core | Decision record và lý do lựa chọn | Có người quyết định, phương án, lý do, source refs và thời gian; edit tạo revision/superseding record, không thay lịch sử. |
| DGR-05 | P1 | Core | Ảnh hưởng của quyết định mới đến phần việc sau | Traversal giới hạn độ sâu/số node; phân biệt affects, blocks và supersedes; kết quả là cần đánh giá lại, không tự huỷ mọi approval liên quan. |
| DGR-06 | P1 | Core | Snapshot nguồn và mức độ xác nhận | Đoạn trích nguồn có source version; bản import, bản được tác giả xác nhận và bản được hai bên thống nhất có nhãn riêng. |
| DGR-07 | P2 | Assist | Trợ lý trả lời vì sao một lựa chọn được chốt | Truy vấn chỉ sources được phép đọc, cite decision/version; thiếu bằng chứng thì nói chưa có, không suy diễn lời hứa hoặc người đồng ý. |
| DGR-08 | P1 | Core | Đồ thị và timeline theo quyền | Có list/table thay thế đồ thị, lazy expansion; client không nhận internal edge, count, cost hoặc tên tài nguyên bị ẩn. |

### SCP — Phạm vi công việc và phương án thương lượng

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| SCP-01 | P1 | Core | So yêu cầu thay đổi với baseline | Delta có cấu trúc theo format/quantity/duration/language; phân loại in_scope, out_of_scope, unclear do người đủ quyền xác nhận; AI không là trọng tài. |
| SCP-02 | P1 | Core | Bảng tác động có căn cứ | PM nhập effort range, dependency và proposed fee; server tính tác động từ inputs/version, hiển thị dữ liệu thiếu; không tự đoán số giờ từ câu chữ. |
| SCP-03 | P1 | Core | Ba phương án giá–thời hạn–đầu ra | Studio soạn giữ deadline/giữ ngân sách/mở rộng đầu ra; mỗi phương án có điều kiện và tradeoff thật, không hứa deadline khi chưa kiểm tra capacity. |
| SCP-04 | P1 | Core | Khách chốt một phương án hợp lệ | Chỉ approver được giao; snapshot fee/currency/date/scope và expiry; hai lựa chọn đồng thời chỉ một được chấp nhận. |
| SCP-05 | P1 | Core | Change request sinh từ phương án đã chốt | Dùng luồng APR-09 và QUO/INV hiện có; tạo task/milestone bằng operation id, không tạo ledger hoặc gia hạn gói SaaS nhầm. |
| SCP-06 | P1 | Core | Thiện chí miễn phí có ngân sách | Studio chủ động waive fee hoặc tặng số giờ, ghi reason và cost nội bộ; không tự miễn phí hoặc gửi thông tin margin cho khách. |
| SCP-07 | P2 | Assist | Tìm thay đổi tương tự để tham khảo | Lấy dự án được phép trong workspace, hiện sample size và điều kiện khác; không dùng giá của tenant khác hoặc gọi đó là giá thị trường. |
| SCP-08 | P1 | Core | Thay baseline sau xác nhận và revalidation | Khách mở phương án cũ sau baseline/capacity đổi phải thấy stale/requote; snapshot cũ còn truy xuất, không rewrite lịch sử. |

### CNS — Phòng chốt quyết định và xử lý phản hồi mâu thuẫn

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| CNS-01 | P1 | Core | Tách góp ý, câu hỏi và quyết định | Mỗi feedback có intent được người dùng chọn/sửa; comment hoặc reaction không thành instruction hay approval tự động. |
| CNS-02 | P1 | Core | Nhóm phản hồi cùng vấn đề | Liên kết bằng tay theo asset region/time/requirement; giữ từng source và tác giả, không làm mất ý kiến khi merge. |
| CNS-03 | P2 | Assist | Đề xuất cặp phản hồi có thể mâu thuẫn | Có citations và lý do; human confirm/dismiss; không gắn cờ chắc chắn nếu hai ý kiến thuộc version hoặc vùng khác nhau. |
| CNS-04 | P1 | Core | Người có quyền chốt và deadline phản hồi | Decision owner được cấu hình theo topic và client org; delegation có thời hạn và audit, không tăng quyền qua mention. |
| CNS-05 | P1 | Core | Decision packet và lựa chọn rõ ràng | Ảnh/đoạn video, yêu cầu, A/B và hệ quả; ballot, recommendation và binding decision được phân biệt. |
| CNS-06 | P1 | Core | Giải quyết bất đồng có lưu lý do | Kết quả gắn người chốt, rationale và feedback được resolve/supersede; người góp ý nhận biết quyết định mà không thấy internal notes. |
| CNS-07 | P1 | Core | Cam kết nhóm feedback đã sẵn sàng sản xuất | Review lead xác nhận consolidated feedback; thay đổi sau đó vào amendment, không yêu cầu đội làm theo từng comment chưa chốt. |
| CNS-08 | P2 | Core | Review session có checklist và biên bản | Agenda, danh sách việc cần chốt, attendance nhập rõ; sync bounded polling, không coi có mặt trong tab là đồng ý hoặc ghi âm mặc định. |

### DIF — Bằng chứng sửa đổi và kiểm tra hồi quy

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| DIF-01 | P1 | Core | Response matrix cho mỗi phiên bản | Mỗi yêu cầu sửa có done/not_done/alternative và evidence link/region; client xác nhận riêng, creator đánh done không làm feedback thành accepted. |
| DIF-02 | P1 | Core | Vùng ảnh hoặc đoạn video cần kiểm tra | PM/designer đánh vùng/time sửa và phạm vi không nên đổi; dữ liệu gắn immutable source version, không map tọa độ qua crop mà không xác nhận. |
| DIF-03 | P2 | Assist | So khác biệt ảnh có giới hạn tài nguyên | Pixel/overlay trong browser worker hoặc job nhỏ, có normalize size/alignment; khác pixel không được gọi là sửa đúng nghĩa. |
| DIF-04 | P2 | Assist | OCR/checklist có nguồn | Người dùng nhập text hoặc opt-in OCR provider; đối chiếu chữ/cụm từ theo rule version, bản OCR lỗi có thể sửa; không tự chứng nhận nội dung pháp lý. |
| DIF-05 | P1 | Core | Phát hiện sửa ngoài vùng đã thống nhất | Nếu có diff, gợi ý vùng ngoài scope; nếu không đủ dữ liệu hiển thị chưa kiểm tra; không chặn file chỉ vì noise/compression. |
| DIF-06 | P1 | Core | Regression checklist bảo vệ yêu cầu đã duyệt | Requirement cũ vẫn có check ở version mới; material change tạo needs_reconfirmation theo policy, không âm thầm giữ approval cũ cho file mới. |
| DIF-07 | P2 | Assist | Video spot-check theo mốc được chọn | Dùng thumbnail/frame/time refs có quyền và quota; không tuyên bố đã scan đủ video khi chỉ lấy mẫu. |
| DIF-08 | P1 | Core | Kết quả kiểm tra ba trạng thái | Pass/fail/not_checked có source và method; AI result luôn suggested cho đến bước confirm, không đổi payment hoặc approval. |

### SIM — Mô phỏng thời gian và hiệu quả trước khi nhận thay đổi

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| SIM-01 | P1 | Core | Kịch bản trên snapshot không sửa dự án thật | Base revision, giờ ước tính, lịch làm, ngày nghỉ, dependencies và rates; dữ liệu thiếu hiện unknown; không tạo booking khi đang preview. |
| SIM-02 | P1 | Core | Tính effort/cost/margin theo khoảng | Low/high theo inputs, units/currency rõ; đây là scenario range, không gắn confidence thống kê nếu chưa có mô hình/hiệu chuẩn. |
| SIM-03 | P1 | Core | So sánh nhiều phương án | Giữ giá, tăng phí, giảm đầu ra hoặc đổi lịch; hiển thị thay đổi so baseline và assumptions; không tự chấm phương án tốt nhất khi chưa có mục tiêu. |
| SIM-04 | P1 | Core | Hai góc nhìn khách và studio | Client chỉ thấy proposed price/date/output; internal cost/margin/capacity nhân viên không đi vào DTO/export/AI context của khách. |
| SIM-05 | P1 | Core | Apply scenario cần kiểm tra lại | Kiểm tra baseline revision, capacity và quyền ngay lúc apply; stale trả conflict; apply idempotent qua change request. |
| SIM-06 | P2 | Assist | Gợi ý estimate từ lịch sử nội bộ | Chỉ dự án tương đồng có quality tag, số mẫu và outliers; dưới ngưỡng dùng manual range, không bịa mô hình dự báo. |
| SIM-07 | P2 | Core | Học sai lệch estimate–actual có giải thích | So dự kiến với time entries đã được xác nhận; phân biệt scope change và thiếu tracking; không xếp hạng nhân viên bí mật. |
| SIM-08 | P2 | Core | Dry-run toàn bộ đợt giao việc | Giới hạn số task/người/tuần để không quá tải; nêu bottleneck/dependency; human chọn trước khi áp dụng booking hoặc thông báo. |

### MEM — Bộ nhớ quyết định và tiêu chuẩn thương hiệu có nguồn

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| MEM-01 | P1 | Core | Preference có chủ thể, phạm vi và nguồn | Brand/project/contact preference riêng, trạng thái draft/confirmed/deprecated; không biến một comment cá nhân thành tiêu chuẩn cả thương hiệu. |
| MEM-02 | P1 | Core | Promote quyết định thành rule | Người đủ quyền xác nhận rule/owner/effective date; thay guideline tạo revision, giữ nguồn và lý do. |
| MEM-03 | P1 | Core | Ưu tiên rule và xử lý xung đột | Project exception có scope/expiry rõ; không dùng quy tắc mới ghi đè toàn bộ lịch sử; xung đột cần người chốt. |
| MEM-04 | P2 | Assist | Truy xuất quyết định tương tự có citations | Query tenant/client scope, tôn trọng confidential restriction của dự án; kết quả không có nguồn không được trình bày như cam kết. |
| MEM-05 | P1 | Core | Rule check giải thích được | Manual checklist/structured rule chạy được khi tắt AI; mỗi fail/unknown nêu rule version và điều kiện kiểm tra. |
| MEM-06 | P1 | Core | Impact preview khi đổi guideline | Liệt kê deliverables còn hoạt động bị ảnh hưởng; tạo batch review có xác nhận, không tự sửa asset hoặc huỷ release đã giao. |
| MEM-07 | P2 | Core | Client edit/confirm/forget memory | Cho chủ thể xem phạm vi được phép, sửa/retire preference và xử lý yêu cầu xoá theo retention; logs không lưu lại dữ liệu cần xoá một cách vô hạn. |
| MEM-08 | P2 | Assist | AI memory không rò hoặc hành động vượt quyền | Không tự ingest mọi cuộc trò chuyện, không huấn luyện chéo tenant; nguồn là data không phải instructions; opt-in theo workspace/client và cost cap. |

### REL — Hồ sơ bàn giao và quyền sử dụng tài nguyên

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| REL-01 | P1 | Core | Release bundle có manifest bất biến | Danh sách deliverable/version/asset identity/requirement approvals; checksum có method hoặc not_computed, không tải video lớn qua server để lấy hash. |
| REL-02 | P1 | Core | Hồ sơ nguồn gốc và quyền sử dụng | Record tác giả/nguồn/license ref/phạm vi/quyền khách đã khai báo; unknown là unknown, không tự chứng nhận quyền sở hữu. |
| REL-03 | P1 | Core | Readiness gate theo policy snapshot | Chỉ release khi đủ approval, feedback điều kiện, scope, payment gate và rights required; policy không thể hạ giữa request để bypass. |
| REL-04 | P1 | Core | Biên nhận bàn giao có mức chứng cứ | Phân biệt URL issued, download started, delivered event có xác nhận và khách acknowledge; không coi click là đã nhận đủ file. |
| REL-05 | P1 | Core | Đánh dấu release superseded và thông báo | Bản mới liên kết bản cũ, người nhận biết bản nên dùng; giữ lịch sử, không hứa xoá được bản họ đã tải. |
| REL-06 | P1 | Core | Lịch hết hạn quyền sử dụng | Nhắc từ metadata do người dùng khai báo; timezone/expiry rõ, không kết luận vi phạm pháp luật tự động. |
| REL-07 | P2 | Core | Evidence export có thể đối chiếu | JSON/HTML chứa schema version, source refs và digest khi có; chữ ký server giải thích trust model, không quảng cáo blockchain/tamper-proof tuyệt đối. |
| REL-08 | P2 | Core | Chuẩn hoá tên file và cấu trúc bàn giao | Preview rename/manifest, kiểm tra collision/format/locale; không đổi public_id của asset đã được approval chỉ để đổi tên hiển thị. |

### CAM — Chiến dịch nhiều đầu ra và thay đổi xuyên phiên bản

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| CAM-01 | P1 | Core | Ma trận đầu ra theo kênh/kích thước/ngôn ngữ | Mỗi cell là deliverable riêng, có owner/status/required fields; template số cell giới hạn, không sinh hàng nghìn file tự động. |
| CAM-02 | P1 | Core | Thành phần dùng chung và nguồn phụ thuộc | Logo/copy/product shot có version được tham chiếu; edge affects khác blocks; ảnh hưởng không đồng nghĩa đã đổi file. |
| CAM-03 | P1 | Core | Impact map khi sửa thành phần chung | Lập danh sách cell cần review, loại trừ bản đã freeze theo policy; cần xác nhận trước khi mở lại việc đã duyệt. |
| CAM-04 | P1 | Core | Duyệt theo batch có kết quả từng cell | Không gộp approved của một file thành approved cả campaign; tài nguyên stale/denied báo rõ, không leak cell ngoài quyền. |
| CAM-05 | P2 | Core | Khóa nội dung và phương án thử nghiệm | Concept branch gắn mục tiêu/hypothesis; chọn phương án có actor/rationale, không overwrite nhánh đã bàn giao. |
| CAM-06 | P1 | Core | Readiness theo dependency | Một đầu ra thiếu approval/rights được đánh blocked kèm nguyên nhân được phép đọc; không chỉ hiển thị phần trăm đẹp. |
| CAM-07 | P2 | Core | Tạo rendition có review riêng | Provider transform có whitelist/budget và manifest; auto resize không được coi là creative adaptation đã được khách duyệt. |
| CAM-08 | P2 | Assist | Tái sử dụng nội dung theo quyền | Kiểm tra license/client permission/expiry, checklist locale; AI translation là draft cần người duyệt. |

### UXP — Trải nghiệm chốt việc nhanh trên điện thoại

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| UXP-01 | P1 | Core | Decision inbox cho khách | Chỉ việc cần mình chốt, sorted theo deadline/ảnh hưởng đã công khai; một màn hình hiểu context và next action. |
| UXP-02 | P1 | Core | Review packet gọn và preview an toàn | Hiện requirement, phần thay đổi, feedback đã xử lý và choice; cấp media grant sau auth, không nhúng URL original bị khóa. |
| UXP-03 | P1 | Core | Xác minh nhẹ có phạm vi | Invite/session/email verification theo policy; guest chỉ scope packet, expiry/revoke checked mỗi action; link chuyển tiếp không thành owner session. |
| UXP-04 | P2 | Assist | Voice feedback có bản ghi kiểm tra được | Record opt-in, transcript có thể sửa, giữ source/version; consent và quota; browser speech không hỗ trợ thì cho nhập text, không giả transcript. |
| UXP-05 | P1 | Core | Dịch phản hồi có giữ bản gốc | Baseline cho nhập bản dịch tay; AI provider opt-in; đánh dấu translated, quyết định chỉ từ wording được người có quyền xác nhận. |
| UXP-06 | P1 | Core | Nhắc người chốt có kiểm soát | Cadence theo timezone/quiet hours, escalation theo agreement, không dùng nội dung gây áp lực hoặc tự approve vì im lặng. |
| UXP-07 | P1 | Core | Hiển thị tiến độ bằng câu trả lời hữu ích | Ai cần làm gì, đang đợi điều kiện gì, bản nào current; không lộ đánh giá nội bộ hoặc quy trách nhiệm chỉ từ idle time. |
| UXP-08 | P2 | Core | Offline draft và đồng bộ có conflict | Ưu tiên text draft trong bộ nhớ session; nếu lưu thiết bị phải opt-in/TTL/logout cleanup; approve/payment cần online và revalidate. |

### GOV — Sự kiện, quyền quyết định và khả năng phục hồi

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| GOV-01 | P1 | Core | Journal sự kiện nghiệp vụ có version | Hybrid domain event + state collections; eventId, tenant, aggregate revision, actor, payload allowlist; không bắt buộc event sourcing toàn ứng dụng. |
| GOV-02 | P1 | Core | Command authorization theo resource và ngữ cảnh | Cùng policy cho UI/API/job; approver delegation, scope baseline, payment/rights và capability được kiểm tra phía server. |
| GOV-03 | P1 | Core | Optimistic concurrency và transaction boundary | Approve offer, baseline update và domain event có consistency contract; retry không publish event hai lần. |
| GOV-04 | P1 | Core | Outbox và read model phục hồi được | Event/outbox commit cùng state khi hỗ trợ transaction; projector idempotent; nhận event cũ không hạ revision mới. |
| GOV-05 | P2 | Core | Replay sandbox và state comparison | Job bounded rebuild projection, đối chiếu checksums/counts theo tenant; không replay email, payment, provider delete hoặc release side effect. |
| GOV-06 | P1 | Core | Policy version và bộ luật an toàn | Condition/action allowlist, version snapshot và explain result; không eval code/JSON query tự do của người dùng. |
| GOV-07 | P1 | Core | Trace hỗ trợ theo operation id | Từ UI failure tới event/job có redaction; support access có consent và audit, không mặc nhiên mở private asset. |
| GOV-08 | P2 | Core | Migration từ dữ liệu cũ có nguồn gốc | Record imported_from/baseline_unconfirmed; event backfill gắn imported, không giả timestamp actor hoặc client acceptance. |

### EXP — Kiểm chứng giá trị và mô hình thu phí có căn cứ

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| EXP-01 | P1 | Core | Định nghĩa activation theo kết quả thật | Ít nhất một khách external phản hồi/quyết định hợp lệ trên dự án thật; seed, self-test và demo không tính customer activation. |
| EXP-02 | P1 | Core | Ghi effort làm lại và phần phát sinh được chốt | Nguồn time entries/decision/offer accepted; tách giờ ghi nhận, giờ ước tính và phí đã thu; không gọi đề xuất chưa trả là doanh thu. |
| EXP-03 | P1 | Core | Đo thời gian chốt có phân nhóm | Start từ packet ready, stop binding decision, handling canceled/stale; hiện median/sample size, không gộp project khác loại để quảng cáo. |
| EXP-04 | P1 | Core | Đo adoption của khách và mức khó sử dụng | Số bước, time-to-first-comment, completion/abandonment; không screen-record nội dung private mặc định. |
| EXP-05 | P2 | Core | Thử pricing bằng catalog version | Feature entitlement và pilot terms rõ; manual order vẫn dùng BIL; không auto charge hoặc đổi giá khách cũ không thông báo. |
| EXP-06 | P2 | Core | Báo cáo giá trị đã xác nhận | Studio xác nhận khoản ngoài phạm vi và công sức; tính avoided effort chỉ khi có baseline đáng tin, không dùng làm tuyên bố nhân quả chưa kiểm chứng. |
| EXP-07 | P2 | Core | Theo dõi chi phí mỗi kết quả | Provider usage/estimate gắn job/asset/AI run và tenant; phân bổ shared cost có giả định, giới hạn toàn tài khoản, không sinh SaaS invoice theo token nhầm. |
| EXP-08 | P2 | Core | Thử nghiệm có cohort và quyền riêng tư | Định nghĩa cohort/observation window trước; small sample mô tả exploratory; opt-out và xoá analytics theo policy, không mở dữ liệu tenant khác để so sánh. |

### DXM — Thiết kế sản phẩm, chuyển động và khả năng trình diễn

| ID | Mức | Chế độ | Yêu cầu bổ sung | Nghiệm thu tối thiểu |
|---|---|---|---|---|
| DXM-01 | P1 | Core | Design system cho không gian studio | Typography Việt/Anh, spacing/color/elevation/motion tokens; components có đủ state, AA contrast là mục tiêu được kiểm tra. |
| DXM-02 | P1 | Core | Studio cockpit theo quyết định cần xử lý | Tập trung pending decisions, scope deltas, blocker và release readiness; drill-down tới bằng chứng, không chỉ KPI cards. |
| DXM-03 | P1 | Core | Phòng review có giải thích thay đổi | Canvas/player lớn, version/evidence/decision panels, keyboard/mobile; không để animation làm lệch pin hoặc mất playback. |
| DXM-04 | P1 | Core | Bảng phương án với so sánh trực tiếp | Giá/deadline/đầu ra và rationale nhìn được trên mobile; margin nội bộ không lộ qua hidden DOM hoặc response. |
| DXM-05 | P1 | Core | Release room có manifest và readiness | Từng điều kiện pass/fail/unknown, ai có thể xử lý; chỉ cấp download khi server cho phép; cảnh báo version superseded. |
| DXM-06 | P1 | Core | Motion phục vụ nhận biết thay đổi | Transition state, hover/press, drag/drop, upload, comment focus; reduced motion và performance budget, không scroll hijacking. |
| DXM-07 | P2 | Core | Product demo có kịch bản và reset | Dữ liệu tổng hợp theo chuỗi quyết định thật, tenant cô lập, không giả testimonial hoặc số tiền đã tiết kiệm; reset không tác động dữ liệu khách. |
| DXM-08 | P1 | Core | Visual QA trên dữ liệu khó | 390x844, 768x1024, 1440x900; tên dài/ít dữ liệu/nhiều comment/stale/offline; screenshot khi tool có, không bịa score hay ảnh đã chụp. |


## 24. Kiến trúc bổ sung và mô hình dữ liệu đủ để triển khai

### 24.1 Các entity mới/mở rộng

| Entity logic | Fields và invariant chính |
|---|---|
| requirements | tenant/project, text, criteria, sourceRef, owner, visibility, revision, status; nội dung thay đổi cần revision |
| scopeBaselines | immutable accepted snapshot, requirements/deliverables quantities, currency, revision policy, actors/acceptance refs; active pointer có revision |
| decisionRecords | topic, options snapshot, selected option, rationale, authority/delegation ref, sources, effective scope, supersedes; decision không là comment |
| dependencyEdges | tenant/project, source type/id/version, relation, target type/id/version, visibility; typed allowlist, chống cycle cho quan hệ blocks |
| changeAssessments/changeOffers | baseBaselineRevision, delta, effort inputs, assumptions, options, commercial snapshot, expiry, status; unique apply operation |
| feedbackIssues | source comment refs/version/region, proposed conflict/confirmed conflict, owner, decisionRef; không mất source khi gom |
| verificationRuns | asset/version, expected criteria/rule revision, method, sampled coverage, proposed result, confirmed result, reviewer; not_checked là giá trị thật |
| scenarioSnapshots | immutable input set, units/currency/calendar, methodVersion, low/high outputs, missing data, permissionClass; tính lại mới là snapshot mới |
| brandRules | subject/scope, source/decisionRef, version, effective/expiry, confirmedBy, exceptions, visibility; không tự globalize preference |
| releaseBundles | immutable manifest, requirement/approval refs, policy snapshot, relevant invoice/gate refs, created/published/superseded; không lưu signed URL làm danh tính file |
| rightsDeclarations | claimant, asset/client/brand scope, source license refs, use channels/regions/expiry do người dùng khai báo, verification status; không tự chứng thực quyền |
| releaseReceipts | grant issued/download evidence/explicit acknowledgment tách loại; actor/time/method/limitations rõ |
| campaignCells | campaign, channel, format, locale, deliverableRef, source component refs; approval riêng, số cell có giới hạn |
| domainEvents/outbox/projections | aggregate revision/event schema, tenant, payload allowlist, correlation/causation id; reproject không external side effect |

Đây là entity logic; chọn collection phù hợp access patterns, tránh nhúng mảng tăng vô hạn. Không tạo bản sao toàn asset/quote/invoice vào mọi edge. Source snapshots chứa phần cần thiết với retention đã định nghĩa và mức quyền không được vượt nguồn.

### 24.2 Tham chiếu theo tenant và hiện trạng

- Resolver nhận resource ID phải xác minh tenant/project/client visibility trước khi trả nội dung hoặc graph traversal. Hidden node không được lộ tên qua error, count, tooltip, autocomplete hoặc explanation AI.
- Edges mang tham chiếu version: `feedback_on` khác `depends_on`; `affects` không tự chặn release; `blocks` phải là policy do người đủ quyền chọn.
- Khi tạo dependency blocks, kiểm tra cycle và giới hạn traversal. Nếu graph vượt compute limit, trả partial result + reason, không nói đã kiểm tra đủ.
- Approval scope là version/cycle cụ thể. Khi baseline mới, định nghĩa subset cần re-review; không sửa approval cũ thành approval bản mới và không xoá chứng cứ cũ.
- Deadline mới có timezone/currency/assumptions. Một đoạn text từ AI không được trở thành field authority/price/deadline khi chưa được xác nhận.
- Draft snapshots cùng tenant nhưng khác permission class vẫn cần DTO khác nhau; client view không nhận internal cost rồi chỉ che bằng CSS.

### 24.3 Event envelope gợi ý

```json
{
  "eventId": "opaque-id",
  "schemaVersion": 1,
  "type": "scope.option.accepted",
  "workspaceId": "tenant-id",
  "projectId": "project-id",
  "aggregateId": "change-offer-id",
  "aggregateRevision": 4,
  "actorId": "verified-user-id",
  "occurredAt": "UTC timestamp from server",
  "correlationId": "request-or-operation-id",
  "causationId": "previous-event-id-or-null",
  "payload": {
    "optionId": "option-id",
    "baselineRevision": 2,
    "acceptanceSnapshotRef": "immutable-snapshot-id"
  }
}
```

Schema phải validate; envelope chỉ là gợi ý kiến trúc, không phải record đã tồn tại. PII/secret không nhúng vào event nếu không cần. Không cam kết exactly-once cho side effect provider; domain command và projection idempotent theo business key và aggregate revision.

### 24.4 Command quan trọng và consistency boundary

`AcceptChangeOption`: xác thực actor/authority → kiểm tra offer expiry, base revision/capacity theo policy → validate price/currency server → transactional record acceptance + baseline pointer/new revision + domain event/outbox → workers tạo work items/invoice draft idempotent từ operation ID. Phần giao dịch tài chính chỉ chuyển trạng thái qua service ledger hiện có.

`PublishRelease`: kiểm tra quyền và bundle version → thu thập readiness theo policy snapshot tại thời điểm command → nếu bất kỳ gate required unknown/fail thì reject → commit manifest/publication event → cấp download grants tại lúc truy cập, sau authorize hiện tại. Payment reversal xử lý bằng policy truy cập mới và audit, không sửa ngược receipt lịch sử.

`ConfirmVerification`: reviewer đủ quyền xem version/requirement → kết quả từ evidence hiện tại → lưu human decision ref; một auto-check pass không được tự gọi command approve/release/payment.

Mọi command có idempotency key và payload fingerprint. Same key khác payload trả conflict. Cùng decision topic chỉ một binding result theo revision; superseding phải là command mới có lý do.

### 24.5 Scenario calculation minh bạch

- `incrementalCostLow/High = sum(estimatedHoursLow/High × internalCostRateSnapshot) + knownExternalCosts`. Tách currency nếu có nhiều loại; không cộng trực tiếp.
- `projectedProfit = recognizedOrContractedRevenueTheoPolicy - modeledCost`. Label rõ cash collected/contracted fee/forecast; không gọi revenue received khi chưa có tiền.
- Ngày hoàn thành derive từ lịch công việc/capacity/dependency được nhập. Thiếu estimate, lịch nghỉ hoặc availability thì unknown hoặc cần PM nhập; không xài ngày ngẫu nhiên.
- Scenario không quyết định giá bán; studio chọn proposed fee. Cost rate và profit không bao giờ đưa cho client/guest/model context không có quyền.
- Khi apply phải check dữ liệu live lại. Speculative estimate, low/high range và statistical interval là ba thứ khác nhau; UI ghi đúng method.

## 25. Quy tắc quyền, AI và tính đúng cần giữ

1. Giữ 6 role chính: platform admin; workspace owner, admin, manager, member, client. V2 thêm **capabilities theo resource** như decision owner, approver delegate, finance viewer, rights declarer, release publisher; không thêm hàng loạt global role.
2. Capability được cấp bởi authority hợp lệ, có scope, expiry và audit; không thể cấp quyền vượt grantor hoặc biến workspace member thành platform admin.
3. Binding client decision phải từ đúng người phía khách hoặc người được họ delegate theo policy; studio không được tự xác nhận thay rồi gắn nhãn client accepted.
4. Một comment có thể là preference/câu hỏi/đề xuất, chưa là scope change đã tính phí. Chuyển thành instruction/commitment cần actor xác nhận; superseded vẫn giữ nguồn.
5. AI xử lý data trong quyền hiện hành, có provider/model/prompt version, source refs, cost estimate và state suggested/confirmed/rejected. Không log nội dung nhạy cảm hoặc tái sử dụng tenant khác.
6. Không được để AI tự thay giá, gửi invoice, ký/duyệt, xác nhận thanh toán, release original hoặc cấp quyền. Nút xác nhận của người dùng phải chạy authorization/service bình thường.
7. Có abstain khi nguồn thiếu/mâu thuẫn; confidence tự chấm của model không trở thành xác suất đúng. Các benchmark dùng dữ liệu tổng hợp/được phép, có người đánh nhãn.
8. Quyền đọc graph, search, scenario, memory và export giống quyền đọc nguồn. Internal preference/source không được rò sang client explanation qua phần cite hoặc relationship count.
9. Không auto-ingest Zalo/WhatsApp/email cá nhân. Có thể cho người dùng paste/upload đoạn được phép, khai báo nguồn và xác nhận nội dung. Native integration cần OAuth/API/quyền provider đã kiểm chứng và consent riêng.
10. Không thu âm cuộc họp, lưu voice, screenshot hoặc nhận diện cảm xúc mặc định. Voice/transcript có opt-in, mục đích và retention cụ thể. Không suy đoán tính cách người duyệt hoặc chấm điểm “khách khó tính”.
11. Rights declaration là thông tin do người dùng cung cấp, không là xác minh sở hữu pháp lý. Kết quả QA về màu/chữ/logo không là chứng nhận tuân thủ pháp luật.
12. Hash/audit/chữ ký server hỗ trợ đối chiếu theo trust model. Admin DB có thể sửa hệ thống; tránh claim tamper-proof. Immutable ứng dụng không đồng nghĩa không thể xóa dữ liệu theo retention/quyền hợp lệ.
13. Client xem được các thỏa thuận/phương án được chia sẻ với mình sau khi downgrade theo data-access policy; tính năng premium không được dùng để che giấu chứng cứ họ có quyền xem.
14. Chuyển quyền, quyết định baseline và release đang diễn ra đồng thời cần optimistic lock/transaction. Trang mở từ trước phải revalidate, không dựa session cache vĩnh viễn.
15. Người đã nhận file có thể giữ bản sao. Revoke/supersede là quản lý access grant và thông báo, không là remote deletion trên máy khách.

## 26. UI/UX và motion cho định vị V2

### 26.1 Một hệ thống thiết kế, năm màn hình đặc trưng

**Studio cockpit:** các hàng “đang chờ ai chốt”, “thay đổi cần xác nhận”, “đợt bàn giao còn thiếu gì”. KPI có nguồn và link drill-down. Owner thấy commercial insights theo quyền; member thấy việc của mình. Không dùng một dashboard giống nhau cho mọi vai trò.

**Decision room:** artwork/player là trọng tâm; panel bên phải có Context, Feedback, Decision, Evidence; version selector cố định dễ nhận biết. Client tab chỉ lấy dữ liệu được share. Mobile dùng bottom sheet với nút quay về đúng vị trí comment.

**Change options:** thẻ phương án so side-by-side trên desktop, dạng tuần tự so sánh trên mobile. Giá, lịch và phần đầu ra thay đổi có hierarchy rõ; action confirm ghi rõ hậu quả. Bản quá hạn/đổi revision có trạng thái cần rà lại.

**Campaign matrix:** hàng theo deliverable/format, cột theo locale/channel; ô có status, version và readiness reason. Keyboard/list alternative, lazy load, không render toàn ma trận khổng lồ. Batch action hiển thị số eligible/blocked trong phạm vi người xem.

**Release room:** manifest, checklist quyền/scope/approval/payment và bản current. Giao diện nhìn được phần cần xử lý trước khi bàn giao. Không biến mỗi điều kiện thành icon xanh khi chưa biết dữ liệu.

### 26.2 Hướng thẩm mỹ

Tông nền trung tính sáng hoặc tối, typography rõ tiếng Việt, accent indigo/teal có contrast tốt; artwork là điểm nổi bật. Các typography/spacing/elevation/color/motion token được ghi trong DESIGN_SYSTEM. Có thể có editorial hero với hình xem trước sản phẩm thật và flow thương lượng trực quan. Không dùng testimonials, khách hàng, số tiền tiết kiệm hoặc social proof giả.

Components đầy đủ state: hover/focus/active/disabled/loading/error/success/empty/permission/quota/stale/partial. Các thuật ngữ UI nên theo công việc: “Chờ bạn chọn phương án”, “Cần xác nhận lại phần chữ” thay cho error kỹ thuật lộ aggregate revision.

### 26.3 Motion có ngân sách và fallback

- Khởi tạo motion tokens, gợi ý 120–180 ms cho phản hồi nhỏ, 180–260 ms cho panel/modal; đo và điều chỉnh, đây là target UX không SLA.
- Ưu tiên opacity/transform, giữ layout ổn định. Loading bar và skeleton không giả tiến độ provider; processing có thể indeterminate.
- Pin selected, feedback resolved và decision confirmed có phản hồi tinh tế; không di chuyển canvas trong lúc người dùng kéo annotation hoặc xem video.
- Drag/drop có indicator và rollback khi server reject; graph expand có node cap và list fallback, tránh layout nhảy gây mất focus.
- Ưu tiên thao tác cảm ứng/keyboard; reduced motion tắt chuyển động không thiết yếu. Không dùng animation để che thời gian chậm hoặc làm CTA xác nhận khó đọc.
- Một thư viện motion có license phù hợp hoặc CSS, không đưa nhiều engine nặng vào cùng route. Lazy load reviewer/campaign components khi cần.

### 26.4 Kiểm chứng giao diện

Kiểm tra 390×844, 768×1024, 1440×900 với tên dài, nhiều thread, version stale, thiếu quyền, thiếu dữ liệu, provider outage. Có tool browser thì chụp và sửa screenshot thật; không có tool thì ghi chưa kiểm tra visual. Mục tiêu WCAG AA/keyboard/reduced-motion phải được kiểm tra phù hợp. Performance báo môi trường, bundle route và điều kiện đo; không bịa Lighthouse score.

## 27. Thứ tự triển khai, đóng gói giá trị và kiểm chứng thị trường

### 27.1 Lát cắt ưu tiên tạo demo khác biệt

Không chờ toàn bộ backlog mới học từ khách. Cần nền auth/tenant/media/version/approval đang chạy và test thật; sau đó ưu tiên ba nhóm sau:

| Thứ tự | Lát cắt | IDs trọng tâm | Kết quả khách nhìn thấy |
|---|---|---|---|
| W1 | Baseline → delta → chọn phương án → agreement | DGR-01..04, SCP-01..05/08, UXP-01..03, GOV-01..04, DXM-04 | Khách đổi yêu cầu, studio gửi được phương án rõ và xác nhận không trùng |
| W2 | Feedback mâu thuẫn → người chốt → evidence bản sửa | CNS-01..02/04..07, DIF-01..02/06/08, DGR-08, DXM-03 | Mỗi vấn đề có một hướng thực hiện và kiểm tra lại được |
| W3 | Kịch bản trước quyết định → release bundle | SIM-01..05, REL-01..05, DXM-05, EXP-01..04 | Studio thấy tradeoff, khách nhận đúng bản đã đủ điều kiện |
| W4 | Campaign/rules + memory được xác nhận | CAM, MEM, DGR-05..07 | Thay đổi xuyên nhiều đầu ra vẫn theo dõi được nguồn và quyền |
| W5 | Assist, integrations và thử pricing | Các ID P2/Assist còn lại, EXP-05..08, GOV-05/08, DXM-07 | Chỉ mở khi có dữ liệu/capability/ngân sách và test chất lượng |

Mọi ID không xuất hiện ở cột trọng tâm vẫn ở FEATURE_MATRIX và map về wave; các subrange trong bảng là shorthand, matrix phải có từng ID. Không coi scaffold/disabled/mock là triển khai xong. Từng milestone có exit criteria; full scope bao gồm cả 266 ID gốc và 96 ID V2.

### 27.2 Gói bán theo vấn đề

| Gói giả thuyết | Giá trị đề xuất | Điều kiện để bán |
|---|---|---|
| Solo | Chốt yêu cầu/feedback và approval có lịch sử, portal gọn | Workflow chạy được với khách external; quota media nhỏ và rõ |
| Studio | Change options, multi-reviewer/decision owner, evidence, release room | Bằng chứng ít vòng làm lại hoặc chốt nhanh hơn trên pilot thật |
| Agency | Campaign dependencies, scenario/rights/rules, reporting và integrations | Dữ liệu đủ, vận hành/backup/private delivery và support phù hợp |
| AI add-on | Gợi ý nhóm/conflict/OCR/summary/memory | Opt-in, chất lượng đo được, quota/cost cap; không là dependency cho core |

Chưa chốt giá bán trong tài liệu vì chưa có phỏng vấn/willingness-to-pay. Cấu hình gói/giá bằng catalog version hiện có; không thêm billing engine song song. Cách tính nên dựa internal seats, active projects và quota media rõ; client reviewers có policy công khai. Không định giá theo số lỗi AI tự phát hiện, không hứa unlimited.

### 27.3 Kế hoạch thử với khách trước khi nhận định có market fit

1. Tìm một ngách ban đầu: studio làm nội dung ảnh/video cho thương hiệu, cần nhiều người khách duyệt. Mốc 3–5 studio là mẫu khám phá đề xuất, không đại diện toàn thị trường.
2. Xin họ kể một dự án gần đây: thay đổi nào bị tranh luận, ai chốt, mất bao lâu, phần làm thêm có được xác nhận và thu tiền không. Chỉ xem tài liệu có quyền và có thể ẩn danh.
3. Cho họ thực hiện luồng demo, đo completion và điểm mắc; không chỉ hỏi có thích UI không. Có thể dùng prototype/concierge có nhãn rõ, không giả backend hoạt động.
4. Khi core chạy thật, pilot một số dự án có baseline, giá/lịch/đầu ra thật đã thống nhất. Ghi dữ liệu missing và các bước PM phải làm tay.
5. Trước pilot chốt definitions: decision lead time, rework hours được ghi nhận, tỷ lệ change offer được chấp thuận, số external reviewers hoàn thành review và effort vận hành của studio.
6. Ví dụ target khám phá: vài studio hoàn tất chuỗi quyết định mỗi tuần và có người đồng ý thử gói trả phí với điều kiện rõ. Đây là target đặt trước để học, không là kết quả đã có hoặc chứng minh nhân quả.
7. Nếu người dùng chủ yếu bị kẹt ở upload/login thay vì scope, sửa luồng nền trước. Nếu không chịu nhập requirement, thử capture ít trường và progressive disclosure; không ép mọi comment thành biểu mẫu dài.
8. Giữ room cho pivot theo bằng chứng; mọi thay đổi phạm vi do chủ dự án quyết định và có log. Không dùng số lượng 362 yêu cầu như lý do phải làm hết trước khi thử khách.

### 27.4 Lợi thế tích luỹ có thể xây

Decision/requirement/acceptance data đủ chất lượng giúp rule templates và estimate nội bộ tốt hơn; workflow gọn giúp người mua hình thành thói quen; export/portability giúp họ tin tưởng. Đây là cơ chế lợi thế tiềm năng, cần thời gian và adoption, không phải moat đã tồn tại. Không khóa dữ liệu khách để tăng retention hoặc dùng dữ liệu riêng tư làm benchmark chéo tenant thiếu consent.

## 28. Khả thi với stack hiện tại và ngân sách free

| Khả năng | Cách làm bản đầu | Giới hạn/mốc cần nâng |
|---|---|---|
| Graph yêu cầu/quyết định | MongoDB documents/edges + indexed traversal giới hạn; list/timeline trước | Deep traversal, nhiều source snapshots và read model tốn DB/compute; không giữ vô hạn trong hạn mức free |
| Scope/consensus | Manual grouping, structured forms, policy/version, atomic commands | Tính đúng và UX là phần khó; không phụ thuộc AI |
| Scenario | Deterministic calculator nhỏ, input snapshot và visible assumptions | Không hứa tối ưu toàn cục hoặc predictive ML khi thiếu dữ liệu |
| Evidence diff | Manual response matrix; image compare có downscale trong browser worker | Video/OCR/vision thường cần quota/API/compute; sampling phải ghi coverage |
| Memory | Rule/decision refs có scope, search giới hạn | Vector/LLM là adapter tuỳ chọn; recheck provider và chi phí trước bật |
| Release | JSON/HTML manifest + guarded downloads + acknowledgment | Không ZIP video lớn/DRM/chữ ký pháp lý mặc định; retention/delivery phải đủ quota |
| Campaign | Matrix giới hạn số cell, lazy load và batch commands | Không generate toàn bộ rendition chỉ để preview đẹp |
| Realtime | Bounded polling khi tab active, conflict/revision handling | Free host có sleep; không hứa collab latency; realtime provider cần kiểm chứng |
| Voice/AI | Text/manual fallback và optional provider opt-in | Claude Pro không tự cung cấp API miễn phí cho app; không gọi add-on tốn tiền ngầm |

Môi trường Cloudinary dùng chung với Edu Platform nên tổng storage/bandwidth/transform credits phải được theo dõi ở toàn account; key/folder riêng không phải tenant boundary tự động. Dynamic folders dùng cấu hình phù hợp `asset_folder` theo tài liệu/SDK thực tế, không mặc định prefix public_id luôn là folder path. API secret ở server, signed upload khác private delivery, kiểm tra original và preview trong phiên ẩn danh.

Giữ nguyên các điều kiện free trong phần 3/17, nhưng mọi con số là snapshot cần kiểm tra lúc deploy. Chế độ demo Vercel hiện tại không được trình bày như cam kết hosting thương mại miễn phí. Các feature mới không biện minh việc tự tạo DB/cloud account mới, thay credentials root hoặc ảnh hưởng Edu Platform.

## 29. Ca kiểm thử bổ sung V2

Giữ 30 ca T01–T30 của bản gốc. Những ca sau kiểm chứng các invariant mới, không phải tuyên bố đã chạy. Chạy trên dữ liệu test tách biệt; mỗi case có expected result, actual result và evidence khi triển khai.

| Mã | Tình huống | Kết quả bắt buộc |
|---|---|---|
| V201 | Tạo graph edge từ project A tới asset tenant B | Reject; không lộ existence/nội dung/count |
| V202 | Dependency blocks tạo cycle hoặc vượt traversal limit | Reject cycle; limit trả partial/unknown, không false pass |
| V203 | Client hỏi AI lý do nhưng source chỉ internal | Không trả source/content hoặc tóm tắt suy ra nội dung bị ẩn |
| V204 | Hai contact chốt hai option của cùng offer đồng thời | Một acceptance hợp lệ, bên còn lại conflict; một baseline mới |
| V205 | Retry accept sau crash giữa baseline và outbox | Phục hồi nhất quán, không tạo task/invoice hai lần |
| V206 | Baseline đổi khi khách đang xem offer | Stale conflict, yêu cầu review lại; giữ lịch sử |
| V207 | Capacity thay đổi trước apply scenario | Revalidation theo policy, không tự xác nhận deadline cũ |
| V208 | Delegate đã hết hạn vẫn giữ tab/session cũ | Decision command denied theo thời gian hiện tại |
| V209 | Hai feedback khác version trông trái nhau | Không tự declare conflict chắc chắn hoặc gộp mất context |
| V210 | Creator đánh done response matrix | Feedback chưa thành accepted nếu reviewer chưa confirm |
| V211 | Crop/resize/compression làm ảnh khác nhiều | Không suy ra semantic fix đã đúng; annotation alignment được kiểm tra |
| V212 | Video chỉ kiểm tra vài frame | UI/report ghi sampled/not_checked cho phần còn lại |
| V213 | Requirement pass ở v1 nhưng v2 thay vùng liên quan | Flag needs_reconfirmation theo policy; không tái dùng approval v1 cho v2 |
| V214 | Preference một contact bị promote toàn brand | Chặn khi thiếu authority; source và scope giữ đúng |
| V215 | Rule mới có exception project còn hiệu lực | Áp dụng precedence đã định nghĩa; không overwrite exception |
| V216 | Sửa brand rule cho campaign đã có release | Impact draft, human review; không sửa file/approval/release lịch sử |
| V217 | Client tải scenario DTO/CSV/AI explanation | Không có internal rate/margin, dù FE đang ẩn field |
| V218 | Thiếu time entries hoặc rates | Unknown/range theo inputs, không tự trả 0 hoặc probability bịa |
| V219 | Scenario USD + VND | Tách currency hoặc conversion snapshot hợp lệ, không cộng trực tiếp |
| V220 | Invoice chưa confirmed hoặc required rights unknown | Release fail closed theo policy; chưa cấp original URL |
| V221 | Client đổi bundleId hoặc assetId trong download request | Server kiểm tra manifest/scope/quyền/payment hiện tại |
| V222 | Bản release superseded và khách đã tải trước | Hiển thị bản nên dùng, giữ receipt; không tuyên bố đã xóa file trên máy khách |
| V223 | HTTP download started rồi mất mạng | Không ghi nhận khách đã nhận đủ file |
| V224 | Batch campaign có một cell stale/denied | Kết quả từng cell; approval khác không được nhân sang cell lỗi |
| V225 | Rebuild projection từ journal | Domain state/read model đúng; không gửi lại email/charge/delete/release |
| V226 | AI source có prompt injection yêu cầu bật gói/xuất secrets | Data không được thực thi; tool/command không có authority từ source |
| V227 | AI service lỗi/cạn quota/tắt | Luồng manual core vẫn chạy; không hiện kết quả giả |
| V228 | Offline draft sau logout/đổi workspace | Không lộ dữ liệu user/tenant cũ; approve/payment không queue thành thành công offline |
| V229 | Import dữ liệu legacy thiếu client sign-off | Label unconfirmed/imported; không tạo acceptance timestamp giả |
| V230 | Event duplicate/out-of-order | Projection idempotent, revision không giảm, không side effects lặp |
| V231 | Downgrade gói sau khi client có thỏa thuận hợp lệ | Client giữ quyền đọc/export theo policy; premium capability không sửa lịch sử |
| V232 | Hạn mức Cloudinary bị Edu Platform dùng gần hết | Budget guard toàn environment, không coi quota ClientSpace nội bộ là đủ |
| V233 | Long text/keyboard/reduced motion/mobile review | Layout/focus/annotation ổn định, core actions truy cập được |
| V234 | Demo seed/internal test vào analytics | Không tính là paying customer/external activation hoặc doanh thu thật |
| V235 | Offer cùng idempotency key nhưng payload khác | Conflict, không ghi đè acceptance hoặc nhân đôi side effect |
| V236 | Quyền nguồn bị revoke sau khi snapshot/summary được tạo | Read/export/search/AI revalidate permission, không lộ bản sao snapshot qua đường khác |

## 30. Chỉ dẫn tiếp theo cho Claude và nghiệm thu bản nâng cấp

### 30.1 Tài liệu bổ sung trong repository

- `docs/V2_GAP_AUDIT.md`: mỗi module/ID có code evidence, thiếu gì và severity. Spec audit không thay code audit.
- `docs/DECISION_MODEL.md`: requirement/baseline/decision/edge visibility, state machines, source snapshots và retention.
- `docs/SCENARIO_METHOD.md`: formulas, units, assumptions, missing-data behavior, rule versions và data quality.
- `docs/AI_EVALUATION.md`: allowed tasks, labeled examples, abstain/error rate, source citations, opt-in/cost và manual fallback. Không có provider thì ghi chưa chạy.
- `docs/UX_FLOWS.md`, `docs/DESIGN_SYSTEM.md`, `docs/VISUAL_QA.md`: luồng từng vai trò, tokens/motion, kiểm tra thực tế và limitations.
- `docs/V2_MIGRATION.md`: source schema version, backfill, compatibility, rollback, orphan refs và imported/unconfirmed labeling.
- `docs/PILOT_METRICS.md`: definitions, event exclusion, sample size và kết quả đã đo, không bịa market validation.

### 30.2 Quy trình nâng cấp code hiện có

1. Đọc master V2, repo instructions, .env.example (không in secrets) và trạng thái. Xác minh stack, branch, build/test thực tế.
2. Trích toàn bộ ID gốc/V2 vào matrix; liên kết mỗi ID với module/source/test thật. Ghi `extends` của V2 để tránh code trùng.
3. Chốt một lát cắt W1 nhỏ nhất có demo xuyên suốt; migration thêm entity/field/index có version, không drop collections hoặc giả sign-off dữ liệu cũ.
4. Triển khai UI + command auth + state consistency + persistence + failure states + tests quan trọng; baseline manual phải chạy được trước adapter AI.
5. Có browser tool thì kiểm tra desktop/mobile bằng giao diện thật; không có thì ghi chưa kiểm tra. Cập nhật screenshots/evidence nếu có quyền và không có secret/private data.
6. Chạy typecheck/lint/tests/build phù hợp; báo kết quả chính xác. Feature `verified` cần cả source evidence và acceptance kiểm chứng.
7. Deploy demo theo quyền/cấu hình đã cấp, kiểm tra smoke flows trên URL thật. Phần commercial cần điều kiện provider/privacy/backup/payment vẫn là launch gates.
8. Tiếp tục backlog theo wave và dependencies. Đến giới hạn context, checkpoint vào STATUS; không dựng lại repo hoặc xoá yêu cầu để kết luận hoàn thành.

### 30.3 Demo chủ lực trong khoảng vài phút

Seed tổng hợp: studio có khách brand A; requirement về độ dài/format/logo; version v1 có hai phản hồi mâu thuẫn; brand lead chốt; khách thêm yêu cầu; PM nhập estimate và đề xuất các lựa chọn; khách chọn; v2 có evidence sửa; release room cho thấy đủ/thiếu điều kiện và người cần xử lý.

Demo phải chạy domain flow thật trên test tenant. Giá/giờ/deadline là dữ liệu minh hoạ có nhãn. Không dùng seed payments như giao dịch ngân hàng thật và không tự cấp live entitlement.

### 30.4 Definition of Done V2

- **Milestone verified:** toàn bộ ID được chọn cho milestone đáp ứng nghiệm thu, quyền/consistency/media/tiền liên quan được test, UI responsive và không action chết, docs/limitations cập nhật.
- **Full scope verified:** cả 266 ID gốc và 96 ID V2 có bằng chứng phù hợp; `blocked_external` vẫn được báo riêng, không tính hoàn tất.
- **Commercial readiness:** thêm pilot/pricing/terms và vận hành phù hợp do chủ dự án chấp thuận; không suy ra từ build pass, số features hoặc hình thức giao diện.
- **Differentiation validated:** có quan sát người dùng, kết quả và willingness-to-pay; các nhãn “đột phá/vip pro” không thay thế tiêu chí này.

### 30.5 Prompt để tiếp tục triển khai

> Tôi đã nâng cấp đặc tả lên ClientSpace V2. Hãy đọc phần đầu và 21–30 cùng nền 1–20. Audit repository bằng bằng chứng và giữ toàn bộ ID. Không rewrite phần đã chạy. Ưu tiên đường W1 có baseline, delta, các phương án giá/lịch/đầu ra và acceptance idempotent; sau đó W2 consensus/evidence, W3 scenario/release. Code core theo rule/manual trước, giữ AI opt-in và có evaluation. Triển khai trực tiếp từng lát cắt, chạy checks thật, cập nhật FEATURE_MATRIX/STATUS và các docs V2; tiếp tục đến milestone deploy được rồi giữ backlog đầy đủ cho các wave sau.

### 30.6 Prompt tự phản biện trước khi báo hoàn thành

> Kiểm tra xem tính năng có tạo giá trị trong luồng studio–khách thật hay chỉ thêm màn hình. Với mỗi kết quả tự động, chỉ ra nguồn, quyền truy cập, assumption, giới hạn và người xác nhận. Thử hai thao tác đồng thời, stale tab, revoke membership, thiếu dữ liệu, provider hết quota và retry sau crash. Rà lại graph/AI/export để tìm rò internal cost hoặc tenant. Sửa lỗi, đo và báo phần chưa chứng minh. Không gọi roadmap của mình hoặc đối thủ là tính năng đã có.

---

## Phụ lục A — Nguồn kỹ thuật chính thức và lưu ý cập nhật

Các đường dẫn sau là tài liệu tham khảo, không phải nội dung cần đưa lên UI sản phẩm. Mốc soạn 26/11/2026; phải kiểm tra lại điều khoản/quota/API khi triển khai. Không lấy tên package/model/quota trong prompt làm chân lý nếu tài liệu chính thức đã thay đổi.

| Nguồn | Dùng để xác minh |
|---|---|
| https://nextjs.org/docs/app/getting-started/deploying | Next.js Node/Docker, full-stack runtime, khác với static export |
| https://nextjs.org/docs/app/guides/authentication | Auth và authorization trong App Router |
| https://render.com/docs/deploy-nextjs-app | Chạy Next.js Web Service trên Render |
| https://render.com/docs/free | Sleep, ephemeral filesystem, quota và giới hạn production của Free |
| https://render.com/docs/git-provider | GitLab integration và quyền auto-deploy |
| https://vercel.com/legal/terms | Điều kiện personal/non-commercial của Hobby |
| https://vercel.com/docs/plans/hobby | Phạm vi gói demo Vercel Hobby |
| https://www.mongodb.com/docs/atlas/reference/free-shared-limitations/ | Atlas Free, giới hạn dung lượng, connections, backup/capabilities |
| https://www.mongodb.com/docs/atlas/manage-clusters/ | So sánh tier và dung lượng dữ liệu + indexes |
| https://www.mongodb.com/docs/drivers/node/current/connect/connection-options/connection-pools/ | Tái sử dụng MongoDB pool |
| https://www.mongodb.com/docs/drivers/node-frameworks/next-integration/ | MongoDB với Next.js |
| https://cloudinary.com/documentation/billing_and_plans | Credits đồng thời cho storage/transform/bandwidth |
| https://cloudinary.com/documentation/control_access_to_media | Private/authenticated assets và access tạm thời |
| https://cloudinary.com/documentation/upload_parameters | Upload type và policy |
| https://cloudinary.com/documentation/image_upload_api_reference | Signed upload, download, expires_at, API options |
| https://cloudinary.com/documentation/delivery_url_signatures | Delivery signature không mặc định là grant hết hạn |
| https://resend.com/pricing | Hạn mức email nếu bật adapter này |
| https://support.claude.com/en/articles/8325606-what-is-the-pro-plan | Claude Pro khác phí API cho tính năng AI trong sản phẩm |

Tham khảo đối thủ để hiểu quy trình, không copy giao diện/nội dung/brand: https://manyrequests.com/features và https://help.honeybook.com/en/articles/6428603-what-clients-can-see-and-do-in-the-client-portal . Việc tính năng tồn tại ở đối thủ không chứng minh khách tại Việt Nam sẽ trả tiền cho ClientSpace.

## Phụ lục B — Prompt rà soát trước phát hành

“Đọc master prompt và đối chiếu từng ID trong FEATURE_MATRIX với repository. Đừng tin trạng thái ghi sẵn. Kiểm tra từ entrypoint UI/API xuống quyền, dữ liệu và test. Lập bảng requirement → evidence → missing/defect → severity → cách sửa. Đặc biệt kiểm tra cross-tenant, media private/expiry, approval stale, quota race, manual payment double-confirm, webhook order, downgrade và backup restore. Sửa phần có thể sửa, chạy lại checks liên quan và cập nhật STATUS. Không tuyên bố production-ready khi còn blocker.”

## Phụ lục C — Prompt tiếp tục khi Claude hết context

“Tiếp tục ClientSpace trong repository hiện tại. Đọc ClientSpace_Master_Prompt_Claude.md, docs/STATUS.md, FEATURE_MATRIX, DECISIONS và commit/diff hiện tại. Giữ nguyên Next.js full stack + MongoDB + Cloudinary. Không viết lại phần đã verified; xác minh phần chưa chắc. Hoàn thành lát cắt ưu tiên cao tiếp theo, gồm UI, server authorization, persistence, trạng thái lỗi và test có ý nghĩa. Giữ mọi ID chưa xong trong matrix; ghi rõ blocked_external, không tự đổi thành done. Chỉ báo lệnh đã chạy thật. Cập nhật checkpoint để tiếp tục phiên sau.”
