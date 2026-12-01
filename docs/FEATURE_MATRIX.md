# FEATURE MATRIX

Tệp này được sinh từ `docs/matrix/status.mjs` bằng `npm run check:matrix -- --write`. Đừng sửa tay.

`verified` nghĩa là tiêu chí nghiệm thu có test hoặc lần chạy được dẫn ở cột Bằng chứng. `implemented_unverified`: code và màn hình đã chạy nhưng chưa có bằng chứng đủ cho tiêu chí. `blocked_external`: cần tài khoản, hợp đồng hoặc hạ tầng chưa có.

## Tổng hợp

| Ưu tiên | verified | implemented_unverified | in_progress | blocked_external | not_started | deferred_by_owner | tổng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| P0 | 88 | 0 | 0 | 6 | 0 | 0 | 94 |
| P1 | 131 | 2 | 2 | 2 | 0 | 0 | 137 |
| P2 | 17 | 5 | 0 | 12 | 1 | 0 | 35 |
| ★ | 53 | 0 | 0 | 6 | 0 | 0 | 59 |
| Tổng | 236 | 7 | 2 | 20 | 1 | 0 | 266 |

## Ký hiệu bằng chứng

- `TN` = tests/tenancy.test.ts
- `PF` = tests/proofing.test.ts
- `MN` = tests/money.test.ts
- `RS` = tests/restore.test.ts
- `OP` = tests/optional.test.ts
- `P1` = tests/p1.test.ts
- `P2` = tests/p2.test.ts
- `AU` = tests/auth.test.ts
- `EA` = tests/e2e/auth.spec.ts
- `EB` = tests/e2e/business.spec.ts
- `ER` = tests/e2e/review.spec.ts
- `EX` = tests/e2e/extras.spec.ts
- `ES` = tests/e2e/site.spec.ts
- `CR` = scripts/crawl.mjs
- `PE` = scripts/perf.mjs
- `SE` = scripts/check-secrets.mjs
- `LI` = scripts/check-licenses.mjs
- `I8` = scripts/check-i18n.mjs

Cách chạy và kết quả gần nhất: xem [STATUS.md](STATUS.md).

## Chưa verified

| ID | Ưu tiên | Trạng thái | Lý do |
| --- | --- | --- | --- |
| PRJ-14 | P2 | implemented_unverified | Đã crawl và axe; chưa có test riêng cho thao tác kéo chỉnh ngày |
| MED-01 | P0 | blocked_external | Luồng đã chạy với provider local; chữ ký Cloudinary thật cần tài khoản (npm run spike:cloudinary) |
| MED-02 | P0 | blocked_external | Tải theo đoạn + thử lại đã viết; video lớn lên Cloudinary thật chưa chạy |
| MED-05 | P0 | blocked_external | Provider local: đã chặn ẩn danh. Cloudinary authenticated + URL hết hạn phải chạy spike bằng tài khoản thật |
| MED-09 | P1 | blocked_external | Preset trong danh sách trắng đã chạy local; biến thể Cloudinary cần tài khoản |
| MED-16 | P2 | implemented_unverified | Mặc định tắt; chưa có quét virus và không quảng cáo là có |
| IMG-12 | P2 | implemented_unverified | PDF mở thẻ mới, góp ý theo số trang; chưa có ghim toạ độ ngay trên trang PDF |
| COM-10 | P2 | implemented_unverified | Cần VAPID và trình duyệt thật để thử đẩy qua FCM/Mozilla/Apple |
| QUO-09 | P2 | blocked_external | Cần nhà cung cấp chữ ký số có hợp đồng; không giả lập |
| INV-11 | P2 | blocked_external | Khung webhook đã có; chưa có merchant account |
| BIL-14 | P2 | blocked_external | Chưa có merchant account |
| BRD-06 | P1 | in_progress | Cổng khách, phòng duyệt, đăng nhập, đăng ký, lời mời, email và trạng thái đã có tiếng Anh; khu studio, quản trị và marketing vẫn tiếng Việt |
| BRD-08 | P2 | blocked_external | Cần tên miền và host hỗ trợ nhiều domain |
| AUT-07 | P2 | blocked_external | Đồng bộ 2 chiều cần OAuth consent của Google. Đã có feed ICS riêng (PRJ-08) |
| AUT-08 | P2 | blocked_external | Cần OAuth Drive được Google duyệt phạm vi |
| AUT-09 | P2 | implemented_unverified | Tài liệu payload có; chưa thử với tài khoản Zapier/Make thật |
| AIX-01 | P2 | blocked_external | Đã kiểm hợp đồng với máy chủ giả; gọi Anthropic thật cần API key |
| AIX-02 | P2 | blocked_external | Như AIX-01 |
| AIX-03 | P2 | blocked_external | Như AIX-01 |
| AIX-04 | P2 | blocked_external | Như AIX-01 |
| AIX-05 | P2 | blocked_external | Như AIX-01 |
| AIX-06 | P2 | not_started | Chưa chọn nhà cung cấp phiên âm; chưa viết adapter |
| ADM-10 | P1 | implemented_unverified | Hiện đủ/thiếu cấu hình; số quota provider thật cần tài khoản |
| SEC-10 | P1 | in_progress | Dọn dữ liệu vận hành đã chạy; thời hạn giữ chứng từ và xoá media của workspace đã đóng cần chủ dự án duyệt |
| SEC-16 | P2 | blocked_external | Cần IdP doanh nghiệp để kiểm chứng; không dựng màn hình giả |
| OPS-03 | P0 | blocked_external | Các lệnh trong pipeline đã chạy local; pipeline trên GitLab chưa chạy vì chưa push |
| OPS-04 | P0 | blocked_external | Chủ dự án yêu cầu chưa deploy. Build với heap 460 MB qua khi bỏ kiểm kiểu; RAM build đo được 2,8 GB, host free có thể không đủ, xem DEPLOY_FREE |
| OPS-06 | P0 | blocked_external | Cần CLOUDINARY_* |
| OPS-10 | P1 | implemented_unverified | Quy trình viết xong; chưa có lần phát hành thật để thử rollback |
| OPS-11 | P1 | blocked_external | Chỉ chạy được sau khi deploy |

## WEB — Website giới thiệu, chuyển đổi và tăng trưởng

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| WEB-01 | P0 ★ | Landing page có định vị rõ | verified | / | src/app/(marketing)/page.tsx | — | ES:landing leads to signup; CR | — |
| WEB-02 | P0 | Trang tính năng theo luồng công việc | verified | /features | src/app/(marketing)/features | — | ES:landing leads to signup | — |
| WEB-03 | P0 ★ | Pricing theo gói | verified | /pricing | src/modules/billing/plans.ts | planCatalogVersions | ES:versioned catalogue; P1:BIL-01 | Giá là dữ liệu cấu hình, chủ dự án chưa duyệt |
| WEB-04 | P0 | Demo sản phẩm cô lập | verified | /demo | src/modules/demo/service.ts | workspaces.isDemo | EB:demo: isolated workspace | — |
| WEB-05 | P0 | Đăng ký quan tâm và liên hệ | verified | /contact | src/modules/admin/service.ts | marketingLeads | ES:contact form saves consent; P1:WEB-05 | — |
| WEB-06 | P0 | FAQ và hướng dẫn bắt đầu | verified | /help | src/app/(marketing)/help | — | ES:landing leads to signup | — |
| WEB-07 | P0 | Điều khoản và quyền riêng tư | verified | /legal/* | src/app/(marketing)/legal | users.consents | ES:landing leads to signup | Nội dung là bản mẫu, cần chủ dự án duyệt trước khi mở bán |
| WEB-08 | P1 | Trang use case theo ngành | verified | /use-cases/* | src/app/(marketing)/use-cases | productEvents | ES:landing leads to signup | — |
| WEB-09 | P1 | Blog, changelog, tài liệu hỗ trợ | verified | /blog, /changelog, /help | src/content/posts.ts | — | ES:SEO: sitemap | — |
| WEB-10 | P1 | SEO và chia sẻ mạng xã hội | verified | sitemap, robots, OG | src/proxy.ts | — | ES:SEO: sitemap | — |
| WEB-11 | P1 | Attribution và funnel | verified | /admin/growth | src/modules/ops/events.ts | productEvents | P1:WEB-05 | — |
| WEB-12 | P2 | Referral và mã chiến dịch | verified | /account/data | src/modules/billing/service.ts | referrals, coupons | P1:WEB-12 | — |

## AUTH — Tài khoản, xác thực và bảo vệ phiên

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AUTH-01 | P0 | Đăng nhập OAuth | verified | /login, /signup | src/modules/auth/oauth.ts | authAccounts | EA:OIDC against a local issuer | Google: yêu cầu uỷ quyền thật đã đúng (PKCE, state, nonce); vòng callback với tài khoản Google thật chưa chạy vì chưa có GOOGLE_CLIENT_ID |
| AUTH-02 | P0 | Đăng xuất và thu hồi phiên | verified | /account/security | src/lib/session.ts, src/lib/jwt.ts | sessions | EA:sessions: list; AU:revocation and expiry | — |
| AUTH-03 | P0 | Bảo vệ route/action/API | verified | mọi entrypoint | src/lib/action.ts, src/lib/api.ts | sessions | TN:T01; EB:CSRF; AU:rejects tampering | — |
| AUTH-04 | P0 | Hồ sơ người dùng | verified | /account | src/modules/auth/service.ts | users | P1:AUTH-04 | — |
| AUTH-05 | P0 | Quản lý phiên đang hoạt động | verified | /account/security | src/lib/session.ts | sessions | EA:sessions: list | — |
| AUTH-06 | P0 | Xác minh danh tính khi nhận lời mời | verified | /invite/[token] | src/modules/workspaces/service.ts | invitations | TN:T03; EA:invite: link alone | — |
| AUTH-07 | P0 | Chống account linking không an toàn | verified | /account/security | src/modules/auth/service.ts | authAccounts | TN:AUTH-07; EA:OIDC against | — |
| AUTH-08 | P1 | Email/password khi bật | verified | /login, /signup, /forgot-password | src/modules/auth/service.ts | users, authTokens | AU:register → SMTP; EA:signup; EA:wrong password | Gửi qua máy chủ SMTP thật: chờ SMTP_* |
| AUTH-09 | P1 | Magic link/OTP qua email khi cấu hình | verified | /login | src/modules/auth/service.ts | authTokens | EA:magic link is single use | — |
| AUTH-10 | P1 | MFA TOTP và mã khôi phục | verified | /account/security, /login/mfa | src/modules/auth/service.ts | users.mfa, recoveryCodes | EA:MFA: enrol | — |
| AUTH-11 | P1 | Reauthentication cho thao tác nhạy cảm | verified | hộp Xác minh lại | src/lib/session.ts | sessions.authAt | EA:MFA: enrol; EX:personal data download | — |
| AUTH-12 | P1 | Xoá tài khoản và yêu cầu dữ liệu cá nhân | verified | /account/data | src/modules/auth/service.ts | users | P1:AUTH-04; OP:SEC-11 | — |

## TEN — Workspace, tenant và đội ngũ

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TEN-01 | P0 | Tạo workspace và onboarding | verified | /onboarding | src/modules/workspaces/service.ts | workspaces | EA:signup | — |
| TEN-02 | P0 ★ | Nhiều workspace trên một tài khoản | verified | chuyển workspace | src/lib/context.ts | memberships | TN:a role in A | — |
| TEN-03 | P0 | Vai trò owner/admin/manager/member/client | verified | /w/*/settings/team | src/lib/permissions.ts | memberships | TN:admin cannot grant; TN:a client never becomes | — |
| TEN-04 | P0 | Mời và quản lý thành viên | verified | /w/*/settings/team | src/modules/workspaces/service.ts | invitations, usageCounters | TN:T03; TN:seat quota counts | — |
| TEN-05 | P0 | Cách ly tenant xuyên suốt | verified | toàn hệ thống | src/lib/context.ts | mọi collection có workspaceId | TN:T01; ER:T06 | — |
| TEN-06 | P0 | Gán thành viên vào dự án | verified | /w/*/projects/*/people | src/lib/context.ts | projectMembers | TN:TEN-06 | — |
| TEN-07 | P0 | Chuyển ownership an toàn | verified | /w/*/settings/team | src/modules/workspaces/service.ts | workspaces.ownerTransfer | TN:ownership moves | — |
| TEN-08 | P1 | Nhóm, phòng ban và vai trò mặc định | verified | /w/*/settings/team | src/modules/workspaces/service.ts | groups | P1:TEN-08 | — |
| TEN-09 | P1 | Chính sách workspace | verified | /w/*/settings | src/modules/workspaces/service.ts | workspaces.policies | P1:TEN-09 | — |
| TEN-10 | P1 | Rời, đình chỉ và kích hoạt lại thành viên | verified | /w/*/settings/team | src/modules/workspaces/service.ts | memberships | TN:T21 | — |
| TEN-11 | P1 | Lưu trữ và đóng workspace | verified | /w/*/settings/data | src/modules/workspaces/service.ts | workspaces.status | P1:TEN-11 | — |
| TEN-12 | P2 ★ | Vai trò tuỳ chỉnh | verified | /w/*/settings/roles | src/modules/workspaces/service.ts | customRoles | P1:TEN-12; TN:admin cannot grant | — |

## CLI — CRM và cổng khách hàng

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| CLI-01 | P0 ★ | Danh bạ công ty và liên hệ | verified | /w/*/clients | src/modules/clients/service.ts | clientOrgs, clientContacts | P1:CLI-01 | — |
| CLI-02 | P0 | Liên kết khách với dự án | verified | /p/* | src/lib/context.ts | clientAccess | TN:CLI-02 | — |
| CLI-03 | P0 ★ | Dashboard khách hàng | verified | /p/* | src/modules/reporting/service.ts | — | ER:T28; CR | — |
| CLI-04 | P0 ★ | Trang tổng quan dự án cho khách | verified | /p/*/projects/* | src/app/p/[slug]/projects | — | TN:unpublished versions; ER:T13 | — |
| CLI-05 | P0 | Mời người đại diện phía khách | verified | /w/*/clients/* | src/modules/clients/service.ts | clientAccess | PF:only a named approver; TN:a client never becomes | — |
| CLI-06 | P0 | Ghi chú nội bộ về khách | verified | /w/*/clients/* | src/modules/clients/service.ts | clientNotes | TN:internal notes, cost | — |
| CLI-07 | P1 | Lead pipeline và chuyển đổi thành khách | verified | /w/*/clients?tab=leads | src/modules/clients/service.ts | leads | P1:CLI-07 | — |
| CLI-08 | P1 | Lịch sử tương tác khách hàng | verified | /w/*/clients/* | src/modules/clients/service.ts | — | P1:CLI-08 | — |
| CLI-09 | P1 | Client profile và billing contact | verified | /w/*/clients/* | src/modules/clients/service.ts | clientOrgs | MN:T25 | — |
| CLI-10 | P1 ★ | Brand kit của khách | verified | /w/*/clients/* | src/modules/clients/service.ts | brandKits | P1:CLI-10 | — |
| CLI-11 | P1 | Guest reviewer có phạm vi | verified | /g/[token], /guest | src/modules/proofing/guests.ts | guestLinks, guestSessions | PF:see only the shared; EB:guest link | — |
| CLI-12 | P2 | Khảo sát hài lòng và testimonial | verified | /p/*/projects/* | src/modules/admin/service.ts | surveys | P1:CLI-12 | — |

## REQ — Brief, yêu cầu dịch vụ và quản lý hàng đợi

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| REQ-01 | P0 ★ | Form brief có cấu trúc | verified | /p/*/requests/new | src/modules/requests/service.ts | requests | EB:request: autosaved | — |
| REQ-02 | P0 | Lưu nháp và gửi yêu cầu | verified | /p/*/requests/new | src/modules/requests/service.ts | requests | EB:request: autosaved; TN:requests: double submit | — |
| REQ-03 | P0 | Request inbox | verified | /w/*/requests | src/modules/requests/service.ts | requests | P1:REQ-05 | — |
| REQ-04 | P0 | Triage và xác nhận phạm vi | verified | /w/*/requests/* | src/modules/requests/service.ts | requests | TN:requests: double submit; OP:AUT-10 | — |
| REQ-05 | P0 | Gán người xử lý và deadline | verified | /w/*/requests/* | src/modules/requests/service.ts | requests, auditEvents | P1:REQ-05 | — |
| REQ-06 | P1 ★ | Form builder tái sử dụng | verified | /w/*/settings/forms | src/modules/requests/service.ts | formTemplates, formVersions | P1:REQ-06 | — |
| REQ-07 | P1 | Danh mục dịch vụ | verified | /w/*/settings/forms | src/modules/requests/service.ts | services | P1:REQ-05; CR | — |
| REQ-08 | P1 ★ | Giới hạn yêu cầu hoạt động | verified | — | src/modules/requests/service.ts | usageCounters | TN:requests: double submit | — |
| REQ-09 | P1 | Checklist kiểm tra brief | verified | /w/*/requests/* | src/modules/requests/service.ts | requests.checklist | TN:requests: double submit | — |
| REQ-10 | P1 | Độ ưu tiên và thứ tự hàng đợi | verified | /w/*/requests?tab=queue | src/modules/requests/service.ts | requests.queueOrder | P1:REQ-10 | — |
| REQ-11 | P1 | Request thành project/task | verified | /w/*/requests/* | src/modules/requests/service.ts | requests.projectId | TN:requests: double submit | — |
| REQ-12 | P2 | Request qua embed/API | verified | POST /api/v1/requests | src/app/api/v1/requests | apiKeys | ES:API key and calendar | Không có widget nhúng sẵn; gọi API từ site của studio |

## PRJ — Dự án, công việc và quản lý tiến độ

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| PRJ-01 | P0 | Tạo, sửa, lưu trữ và sao chép dự án | verified | /w/*/projects | src/modules/projects/service.ts | projects | TN:copy carries structure | — |
| PRJ-02 | P0 | Milestone và deliverable | verified | /w/*/projects/* | src/modules/projects/service.ts | milestones, deliverables | PF:accepting a change request; P1:PRJ-05 | — |
| PRJ-03 | P0 | Task và checklist | verified | /w/*/projects/*/tasks | src/modules/projects/service.ts | tasks | TN:dependencies stay acyclic; EB:kanban | — |
| PRJ-04 | P0 | List/Kanban và bộ lọc | verified | /w/*/projects/*/tasks | src/components/task-board.tsx | tasks | EB:kanban: drag saves | — |
| PRJ-05 | P0 | Progress và trạng thái dự án | verified | /w/*/projects/*/settings | src/modules/projects/service.ts | projects.status | P1:PRJ-05 | — |
| PRJ-06 | P0 | Activity timeline theo quyền | verified | /w/*/activity, /p/* | src/modules/projects/service.ts | activityEvents | P1:PRJ-06 | — |
| PRJ-07 | P1 ★ | Project template | verified | /w/*/projects/new | src/modules/projects/service.ts | projectTemplates | P1:PRJ-07 | — |
| PRJ-08 | P1 | Calendar và lịch deadline | verified | /w/*/calendar, /api/calendar | src/modules/projects/service.ts | — | P1:PRJ-08; ES:API key and calendar | — |
| PRJ-09 | P1 | Phụ thuộc task và blocker | verified | /w/*/projects/*/tasks | src/modules/projects/service.ts | tasks.blockedBy | TN:dependencies stay acyclic | — |
| PRJ-10 | P1 | Workload và capacity | verified | /w/*/time?tab=load | src/modules/projects/service.ts | — | P1:PRJ-10 | — |
| PRJ-11 | P1 | Bulk actions | verified | /w/*/projects/*/tasks | src/modules/projects/service.ts | tasks | TN:stale board move | — |
| PRJ-12 | P1 | Custom fields và saved views | verified | /w/*/projects/*/settings | src/modules/projects/service.ts | customFields, savedViews | P1:PRJ-12 | — |
| PRJ-13 | P1 | Search trong dự án/workspace | verified | Ctrl K | src/modules/projects/service.ts | index tenant | TN:internal feedback is absent | Tìm theo regex có giới hạn, không phải full-text index |
| PRJ-14 | P2 | Timeline/Gantt | implemented_unverified | /w/*/projects/*/timeline | src/app/w/[slug]/projects/[id]/timeline | tasks, milestones | CR | Đã crawl và axe; chưa có test riêng cho thao tác kéo chỉnh ngày |

## MED — Media, upload và thư viện tài sản

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| MED-01 | P0 ★ | Signed direct upload ảnh | blocked_external | uploader | src/modules/media/service.ts | uploadIntents | PF:rejects forged | Luồng đã chạy với provider local; chữ ký Cloudinary thật cần tài khoản (npm run spike:cloudinary) |
| MED-02 | P0 | Upload video có tiến độ | blocked_external | uploader | src/components/upload.tsx | uploadIntents | ER:upload v3 | Tải theo đoạn + thử lại đã viết; video lớn lên Cloudinary thật chưa chạy |
| MED-03 | P0 | Finalize upload đã xác minh | verified | — | src/modules/media/service.ts | uploadIntents, mediaAssets | PF:rejects forged; PF:concurrent finalize | Đối chiếu provider thật nằm trong MED-01 |
| MED-04 | P0 | Metadata file trong MongoDB | verified | — | src/modules/media/service.ts | mediaAssets | PF:concurrent finalize; RS:T26 | — |
| MED-05 | P0 ★ | Media riêng tư mặc định | blocked_external | /api/media/* | src/modules/media/provider.ts | mediaAssets | ER:T06; PF:see only the shared | Provider local: đã chặn ẩn danh. Cloudinary authenticated + URL hết hạn phải chạy spike bằng tài khoản thật |
| MED-06 | P0 | Thư viện và thư mục theo dự án | verified | /w/*/media | src/modules/media/service.ts | mediaAssets | P1:MED-06 | — |
| MED-07 | P0 | Giới hạn dung lượng và quota reservation | verified | /w/*/settings/usage | src/modules/billing/entitlements.ts | quotaReservations | PF:concurrent reservations | — |
| MED-08 | P0 | Xóa file có quy trình | verified | /w/*/media | src/modules/media/service.ts | mediaAssets, jobs | PF:restore adds a version | — |
| MED-09 | P1 ★ | Preview ảnh và video tối ưu | blocked_external | phòng duyệt | src/modules/media/provider.ts | — | ER:T06; ER:T28 | Preset trong danh sách trắng đã chạy local; biến thể Cloudinary cần tài khoản |
| MED-10 | P1 | Batch upload và duplicate detection | verified | uploader | src/modules/media/service.ts | mediaAssets.checksum | P1:MED-10 | — |
| MED-11 | P1 | Thumbnail và trạng thái xử lý | verified | uploader | src/modules/media/service.ts | mediaAssets.status | PF:rejects forged | Trạng thái transcode phía Cloudinary: chờ tài khoản |
| MED-12 | P1 | Download đơn lẻ và manifest bàn giao | verified | /p/*/files | src/modules/media/service.ts | — | ER:INV: client claim; MN:T19 | Không ZIP: tải từng tệp theo danh sách |
| MED-13 | P1 | Orphan reconciliation | verified | job | src/modules/media/service.ts | uploadIntents | PF:concurrent reservations; P1:MED-13 | — |
| MED-14 | P1 | Báo cáo storage/bandwidth | verified | /w/*/settings/usage | src/modules/media/service.ts | usageCounters | P1:MED-06 | Băng thông provider không được suy diễn, chỉ hiện byte nội bộ |
| MED-15 | P1 | Ảnh đại diện/logo public có chủ đích | verified | /w/*/settings/branding | src/modules/media/service.ts | mediaAssets.isPublic | P1:MED-15 | — |
| MED-16 | P2 | Raw attachment PDF/ZIP khi bật | implemented_unverified | uploader (raw) | src/modules/media/provider.ts | mediaAssets | PF:rejects forged | Mặc định tắt; chưa có quét virus và không quảng cáo là có |

## VER — Phiên bản và kiểm soát thay đổi

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VER-01 | P0 ★ | Phiên bản bất biến của deliverable | verified | phòng duyệt | src/modules/proofing/versions.ts | assetVersions | PF:concurrent finalize; PF:restore adds | — |
| VER-02 | P0 | Current version và lịch sử | verified | phòng duyệt | src/modules/proofing/versions.ts | assetVersions | PF:restore adds a version | — |
| VER-03 | P0 ★ | Feedback gắn đúng version | verified | phòng duyệt | src/modules/proofing/review.ts | threads.versionId | ER:VER-03 | — |
| VER-04 | P0 | Thông báo có version mới | verified | phòng duyệt | src/components/review/room.tsx | — | ER:VER-03 | — |
| VER-05 | P1 ★ | So sánh hai ảnh | verified | So sánh | src/components/review/compare.tsx | — | ES:compare: two images | — |
| VER-06 | P1 | Ghi chú thay đổi của phiên bản | verified | phòng duyệt | src/modules/proofing/versions.ts | assetVersions.changelog | ER:upload v3 | — |
| VER-07 | P1 | Khôi phục bản trước thành bản mới | verified | phòng duyệt | src/modules/proofing/versions.ts | assetVersions.restoredFrom | PF:restore adds a version | — |
| VER-08 | P1 | Version numbering an toàn đồng thời | verified | — | src/modules/proofing/versions.ts | unique(deliverable, number) | PF:VER-08 | — |

## IMG — Góp ý trực tiếp trên ảnh

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| IMG-01 | P0 ★ | Image review canvas | verified | phòng duyệt | src/components/review/stage-image.tsx | — | ER:T12; PE | — |
| IMG-02 | P0 ★ | Pin comment theo tọa độ chuẩn hóa | verified | phòng duyệt | src/components/review/marks.tsx | threads.anchor | ER:T12 | — |
| IMG-03 | P0 | Thread tại marker | verified | phòng duyệt | src/modules/proofing/review.ts | threads, comments | PF:stays on its version; ER:VER-03 | — |
| IMG-04 | P0 | Danh sách feedback và điều hướng | verified | phòng duyệt | src/components/review/panel.tsx | — | ER:keyboard only | — |
| IMG-05 | P0 | Trạng thái open/resolved và bộ lọc | verified | phòng duyệt | src/components/review/panel.tsx | threads.status | P1:IMG-08; PF:clients resolve only | — |
| IMG-06 | P0 ★ | Internal/client-visible feedback | verified | phòng duyệt | src/modules/proofing/review.ts | threads.visibility | ER:T13; TN:internal feedback is absent | — |
| IMG-07 | P1 | Vùng chữ nhật và nét đánh dấu | verified | phòng duyệt | src/components/review/marks.tsx | threads.anchor | P1:IMG-08; PF:stays on its version | — |
| IMG-08 | P1 | Mention và người theo dõi | verified | phòng duyệt | src/modules/proofing/review.ts | comments.mentions | P1:IMG-08 | — |
| IMG-09 | P1 | Edit/delete comment có lịch sử | verified | phòng duyệt | src/modules/proofing/review.ts | comments.history | PF:clients resolve only | — |
| IMG-10 | P1 ★ | Chuyển feedback thành task | verified | phòng duyệt | src/modules/proofing/review.ts | tasks.source | P1:IMG-08; TN:internal feedback is absent | — |
| IMG-11 | P1 | Reaction và đánh dấu quan trọng | verified | phòng duyệt | src/modules/proofing/review.ts | comments.reactions | P1:IMG-11 | — |
| IMG-12 | P2 | PDF proofing khi bật raw media | implemented_unverified | phòng duyệt | src/components/review/room.tsx | threads.anchor.page | PF:stays on its version | PDF mở thẻ mới, góp ý theo số trang; chưa có ghim toạ độ ngay trên trang PDF |

## VID — Góp ý trực tiếp trên video

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VID-01 | P1 ★ | Video review player | verified | phòng duyệt | src/components/review/stage-video.tsx | — | ER:VID timestamp | Kiểm tra trên Edge; Safari/iOS thật chưa chạy |
| VID-02 | P1 ★ | Comment tại timestamp | verified | phòng duyệt | src/modules/proofing/review.ts | threads.anchor | ER:VID timestamp | — |
| VID-03 | P1 ★ | Comment theo đoạn thời gian | verified | phòng duyệt | src/modules/proofing/review.ts | threads.anchor | ER:VID timestamp | — |
| VID-04 | P1 | Annotation trên frame | verified | phòng duyệt | src/components/review/stage-video.tsx | threads.anchor | ER:VID timestamp | — |
| VID-05 | P1 | Timeline marker và bộ lọc | verified | phòng duyệt | src/components/review/stage-video.tsx | — | ER:VID timestamp; ER:T13 | — |
| VID-06 | P1 | Frame stepping theo khả năng player | verified | phòng duyệt | src/components/review/stage-video.tsx | — | ER:VID timestamp | Ghi rõ là ước tính 1/30 giây, không hứa chính xác từng khung |
| VID-07 | P1 | Phím tắt review có trợ giúp | verified | phòng duyệt | src/components/review/room.tsx | — | ER:keyboard only | — |
| VID-08 | P1 | Xử lý URL hết hạn khi đang xem | verified | phòng duyệt | src/app/api/media/[id]/access | — | ER:T07 | Hết hạn URL Cloudinary thật: thuộc MED-05 |
| VID-09 | P1 | Video version comparison | verified | So sánh | src/components/review/compare.tsx | — | ES:compare: two images | — |
| VID-10 | P2 | Subtitle/transcript review | verified | phòng duyệt | src/modules/proofing/subtitles.ts | assetVersions.cues | P1:VID-10 | — |

## APR — Duyệt, vòng sửa và kiểm soát phạm vi

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| APR-01 | P0 ★ | Gửi yêu cầu duyệt | verified | phòng duyệt | src/modules/proofing/review.ts | reviewCycles | ER:upload v3; PF:only a named approver | — |
| APR-02 | P0 ★ | Approve hoặc request changes | verified | phòng duyệt | src/modules/proofing/review.ts | reviewDecisions | PF:T09; PF:T11; ER:T28 | — |
| APR-03 | P0 ★ | Snapshot bằng chứng duyệt | verified | /evidence/* | src/modules/proofing/review.ts | reviewDecisions.snapshot | PF:snapshot is complete | — |
| APR-04 | P0 | Thu hồi yêu cầu duyệt trước quyết định | verified | phòng duyệt | src/modules/proofing/review.ts | reviewCycles | PF:withdrawn cycle | — |
| APR-05 | P0 | Người duyệt chính và người góp ý | verified | /w/*/projects/*/people | src/modules/proofing/review.ts | clientAccess.roles | PF:only a named approver | — |
| APR-06 | P1 ★ | Duyệt nhiều người | verified | phòng duyệt | src/modules/proofing/review.ts | reviewCycles.policy | PF:T10; PF:aggregate policies | — |
| APR-07 | P1 ★ | Đếm vòng sửa | verified | phòng duyệt | src/modules/proofing/review.ts | deliverables.revisionsUsed | PF:T11 | — |
| APR-08 | P1 ★ | Cảnh báo hết vòng sửa | verified | phòng duyệt | src/components/review/decision.tsx | deliverables | P1:APR-08 | — |
| APR-09 | P1 ★ | Change request ngoài phạm vi | verified | /p/*/projects/*/changes | src/modules/quotes/service.ts | changeRequests | PF:accepting a change request; EB:change request accepted | — |
| APR-10 | P1 | Reopen sau approve | verified | phòng duyệt | src/modules/proofing/review.ts | reviewCycles | PF:snapshot is complete | — |
| APR-11 | P1 | Reminder, hạn duyệt và overdue | verified | job | src/modules/proofing/review.ts | jobs | PF:silence never approves | — |
| APR-12 | P1 ★ | Gói biên bản bàn giao/duyệt | verified | /evidence/* | src/modules/proofing/review.ts | reviewDecisions | ER:T28; PF:snapshot is complete | — |

## COM — Trao đổi, thông báo và lịch hoạt động

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| COM-01 | P0 | Thảo luận dự án theo thread | verified | /…/discussion | src/modules/proofing/discussion.ts | threads | P1:COM-01; EB:CSRF, hostile | — |
| COM-02 | P0 | In-app notification center | verified | chuông, /account/notifications | src/modules/notifications/inbox.ts | notifications | P1:COM-02 | — |
| COM-03 | P0 | Thông báo sự kiện quan trọng | verified | — | src/modules/ops/events.ts | notifications.dedupeKey | P1:COM-02; OP:is opt-in | — |
| COM-04 | P0 | Notification preferences | verified | /account/notifications?tab=prefs | src/modules/ops/events.ts | users.prefs | P1:COM-02 | — |
| COM-05 | P1 | Transactional email templates | verified | email | src/modules/notifications/email.ts | emailDeliveries | AU:register → SMTP; EA:signup | — |
| COM-06 | P1 | Email queue và retry | verified | job | src/modules/notifications/smtp.ts, src/modules/ops/jobs.ts | jobs, emailDeliveries | PF:T22; PF:reclaims; AU:reports what the server | Máy chủ SMTP thật: chờ SMTP_* |
| COM-07 | P1 | Digest và quiet hours | verified | job | src/modules/ops/handlers.ts | users.prefs | PF:quiet hours; P2:COM-07 | — |
| COM-08 | P1 | Activity feed xuyên dự án | verified | /w/*/activity | src/modules/projects/service.ts | activityEvents | P1:PRJ-06 | — |
| COM-09 | P1 | Thông báo được gửi/đọc có giới hạn | verified | /admin/providers | src/modules/notifications/email.ts | emailDeliveries | PF:T27; AU:reports what the server | — |
| COM-10 | P2 | Web push khi được cấp quyền | implemented_unverified | /account/notifications?tab=prefs | src/modules/notifications/push.ts, public/sw.js | users.push | OP:COM-10 | Cần VAPID và trình duyệt thật để thử đẩy qua FCM/Mozilla/Apple |

## QUO — Báo giá, thoả thuận và onboarding thương mại

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| QUO-01 | P1 ★ | Quote builder | verified | /w/*/quotes/new | src/modules/quotes/service.ts | quotes | MN:discount → tax order; EB:quote: client accepts | — |
| QUO-02 | P1 ★ | Mẫu báo giá và bộ dịch vụ | verified | /w/*/quotes | src/modules/quotes/service.ts | quoteTemplates | P2:QUO-02 | — |
| QUO-03 | P1 | Quote version và thời hạn | verified | /w/*/quotes/* | src/modules/quotes/service.ts | quotes | MN:T25 | — |
| QUO-04 | P1 ★ | Khách chấp thuận/từ chối báo giá | verified | /p/*/quotes/* | src/modules/quotes/service.ts | quotes.decision | EB:quote: client accepts; MN:T25 | — |
| QUO-05 | P1 | Đặt cọc và mốc thanh toán | verified | /w/*/quotes/* | src/lib/money.ts | quotes.schedule | MN:discount → tax order; EB:quote: client accepts | — |
| QUO-06 | P1 | Agreement nghiệp vụ | verified | /p/*/quotes/* | src/modules/quotes/service.ts | quotes.decision.snapshot | MN:T25 | — |
| QUO-07 | P1 | Quote thành project/invoice | verified | /w/*/quotes/* | src/modules/quotes/service.ts | quotes.projectId | MN:T25; EB:quote: client accepts | — |
| QUO-08 | P1 | Client onboarding checklist | verified | /p/*/projects/* | src/modules/projects/service.ts | projects.checklist | P2:QUO-08 | — |
| QUO-09 | P2 | Chữ ký điện tử qua provider | blocked_external | — | — | — | — | Cần nhà cung cấp chữ ký số có hợp đồng; không giả lập |

## INV — Tiền studio thu của khách hàng

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| INV-01 | P1 ★ | Invoice/yêu cầu thanh toán thương mại | verified | /w/*/invoices | src/modules/invoices/service.ts | studioInvoices | MN:T25; ER:INV: client claim | — |
| INV-02 | P1 | Tính tiền và làm tròn | verified | — | src/lib/money.ts | — | MN:parses without floats | — |
| INV-03 | P1 ★ | Thanh toán một phần và nhiều đợt | verified | /w/*/invoices/* | src/modules/invoices/service.ts | studioPaymentAllocations | MN:concurrent allocations | — |
| INV-04 | P1 ★ | Chuyển khoản và đối soát thủ công | verified | /w/*/payments | src/modules/invoices/service.ts | studioPayments | MN:client claim changes nothing; ER:INV: client claim | — |
| INV-05 | P1 | Biên lai và lịch sử payment | verified | /w/*/invoices/* | src/modules/invoices/service.ts | studioPayments | MN:client claim changes nothing | — |
| INV-06 | P1 | Công nợ và overdue | verified | /w/*/invoices | src/modules/invoices/service.ts | studioInvoices.remindedAt | P1:INV-06 | — |
| INV-07 | P1 ★ | Payment gate khi bàn giao | verified | phòng duyệt, /p/*/files | src/modules/proofing/versions.ts | — | MN:T19; ER:T28 | Video xem trước khi còn khoá có giới hạn, xem SECURITY §Media |
| INV-08 | P1 | Void, credit adjustment và refund | verified | /w/*/invoices/* | src/modules/invoices/service.ts | studioAdjustments | MN:concurrent allocations | — |
| INV-09 | P1 | Xuất chứng từ và báo cáo thu | verified | In / PDF, CSV | src/modules/reporting/service.ts | — | TN:neutralises CSV; CR | — |
| INV-10 | P1 | Khách xem khoản phải trả | verified | /p/*/invoices | src/modules/invoices/service.ts | — | MN:permissions: admin without | — |
| INV-11 | P2 | Payment gateway adapter | blocked_external | — | src/modules/ops/integrations.ts | webhookEvents | MN:inbound: bad signature | Khung webhook đã có; chưa có merchant account |
| INV-12 | P2 | Thu tiền định kỳ của studio | verified | /w/*/invoices?tab=recurring | src/modules/invoices/service.ts | recurringInvoices | MN:recurring creates drafts | Không auto-charge |

## BIL — Tiền người dùng trả cho SaaS ClientSpace

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BIL-01 | P0 ★ | Plan catalog có version | verified | /pricing, /admin/plans | src/modules/billing/plans.ts | planCatalogVersions | P1:BIL-01 | — |
| BIL-02 | P0 ★ | Entitlement enforcement server-side | verified | — | src/modules/billing/entitlements.ts | usageCounters | TN:plan gates hold; PF:concurrent reservations | — |
| BIL-03 | P0 | Free/trial/paid và trạng thái subscription | verified | /w/*/settings/billing | src/modules/billing/service.ts | saasSubscriptions | MN:trial once per owner; MN:T20 | — |
| BIL-04 | P0 ★ | Đăng ký gói bằng chuyển khoản thủ công | verified | /w/*/settings/billing | src/modules/billing/service.ts | saasOrders, saasPayments | MN:confirm grants once; EB:SaaS order | — |
| BIL-05 | P0 | Tách billing owner và workspace members | verified | /w/*/settings/billing | src/lib/permissions.ts | — | MN:T18 | — |
| BIL-06 | P0 | Usage dashboard | verified | /w/*/settings/usage | src/modules/billing/entitlements.ts | usageCounters | P1:QUO-02 | — |
| BIL-07 | P1 ★ | Upgrade và ngày có hiệu lực | verified | /w/*/settings/billing | src/modules/billing/service.ts | saasSubscriptions | P1:BIL-07 | — |
| BIL-08 | P1 | Downgrade và vượt quota | verified | /w/*/settings/billing | src/modules/billing/service.ts | saasSubscriptions.scheduled | MN:T20 | — |
| BIL-09 | P1 | Gia hạn, hủy và grace period | verified | /w/*/settings/billing | src/modules/billing/service.ts | saasSubscriptions | MN:T20 | — |
| BIL-10 | P1 | Coupon và ưu đãi | verified | /admin/plans | src/modules/billing/service.ts | coupons | MN:trial once per owner | — |
| BIL-11 | P1 | SaaS payment ledger và refund | verified | /admin/billing?tab=ledger | src/modules/billing/service.ts | saasLedger | MN:refund cannot exceed | — |
| BIL-12 | P1 | Billing history và biên nhận | verified | /w/*/settings/billing/* | src/modules/billing/service.ts | saasOrders | EB:SaaS order | — |
| BIL-13 | P1 | Entitlement reconciliation | verified | /admin/billing | src/modules/billing/service.ts | entitlementOverrides | MN:T14 | — |
| BIL-14 | P2 | Checkout và subscription tự động | blocked_external | — | — | webhookEvents | MN:inbound: bad signature | Chưa có merchant account |

## TIM — Theo dõi thời gian, retainer và hiệu quả

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| TIM-01 | P1 ★ | Timer theo task/project | verified | /w/*/time | src/modules/time/service.ts | runningTimers | MN:one running timer | — |
| TIM-02 | P1 | Nhập giờ thủ công và sửa giờ | verified | /w/*/time | src/modules/time/service.ts | timeEntries | MN:one running timer | — |
| TIM-03 | P1 | Billable/non-billable và rate snapshot | verified | /w/*/time?tab=rates | src/modules/time/service.ts | rateCards | MN:one running timer; P1:TIM-06 | — |
| TIM-04 | P1 | Timesheet và duyệt giờ | verified | /w/*/time?tab=approve | src/modules/time/service.ts | timesheets | MN:one running timer | — |
| TIM-05 | P1 ★ | Retainer theo giờ/credit | verified | /w/*/invoices?tab=retainers | src/modules/time/service.ts | retainers | MN:retainer spends | — |
| TIM-06 | P1 ★ | Ước tính so với thực tế | verified | /w/*/projects/*/budget | src/modules/time/service.ts | timeEntries | P1:TIM-06 | — |
| TIM-07 | P1 | Budget và cảnh báo vượt | verified | /w/*/projects/*/budget | src/modules/time/service.ts | projects.budgetMinutes | P2:TIM-07 | — |
| TIM-08 | P1 ★ | Margin ước tính của dự án | verified | /w/*/projects/*/budget | src/modules/time/service.ts | — | P1:TIM-06 | — |
| TIM-09 | P2 | Invoice từ giờ đã duyệt | verified | /w/*/projects/*/budget | src/modules/time/service.ts | timeEntries.invoiceId | MN:one running timer | — |

## REP — Dashboard và báo cáo có giá trị kinh doanh

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| REP-01 | P0 | Dashboard studio | verified | /w/* | src/modules/reporting/service.ts | — | P1:REP-01 | — |
| REP-02 | P0 | Dashboard cá nhân | verified | /w/*/my-work | src/modules/projects/service.ts | — | P1:REP-01 | — |
| REP-03 | P1 ★ | Approval turnaround và revision count | verified | /w/*/reports | src/modules/reporting/service.ts | reviewCycles | P1:REP-03 | — |
| REP-04 | P1 | Delivery và workload report | verified | /w/*/reports | src/modules/reporting/service.ts | projects.dueSnapshot | P1:REP-03 | — |
| REP-05 | P1 ★ | Revenue/receivable report | verified | /w/*/reports?tab=revenue | src/modules/reporting/service.ts | studioPayments | P1:REP-03 | — |
| REP-06 | P1 ★ | Client/project profitability | verified | /w/*/reports?tab=profit | src/modules/reporting/service.ts | timeEntries | TN:internal notes, cost; P1:TIM-06 | — |
| REP-07 | P1 | Product activation funnel cho SaaS owner | verified | /admin/growth | src/modules/admin/service.ts | productEvents | P2:REP-07 | — |
| REP-08 | P1 | Usage và health report | verified | /w/*/reports?tab=health | src/modules/reporting/service.ts | — | P2:REP-07 | — |
| REP-09 | P1 | CSV/JSON export có quyền | verified | /w/*/reports?tab=export | src/app/api/export | — | TN:neutralises CSV; TN:internal feedback is absent | — |
| REP-10 | P2 | Scheduled reports | verified | /w/*/reports | src/modules/ops/handlers.ts | scheduledReports | P1:REP-01 | — |

## BRD — Thương hiệu, ngôn ngữ và trải nghiệm trả phí

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BRD-01 | P0 | Design system nhất quán | verified | toàn hệ thống | src/app/globals.css, src/components/ui | — | CR | 366 lượt màn hình, axe 0 lỗi |
| BRD-02 | P0 | Responsive desktop/tablet/mobile | verified | toàn hệ thống | — | — | CR; ER:T28 | 390, 768, 1440: không tràn ngang |
| BRD-03 | P1 ★ | Logo, màu và tên portal của studio | verified | /w/*/settings/branding | src/modules/workspaces/service.ts | workspaces.branding | ES:branding: pale accent | — |
| BRD-04 | P1 ★ | White-label theo gói | verified | cổng khách, email | src/components/shell/portal-shell.tsx | workspaces.branding | P2:BRD-04 | — |
| BRD-05 | P1 | Light/dark/system theme | verified | nút sáng/tối | src/lib/locale.ts | users.theme | ES:branding: pale accent; CR | — |
| BRD-06 | P1 | Tiếng Việt/Anh và timezone | in_progress | cổng khách, phòng duyệt | src/lib/i18n.en.ts | users.locale | EX:English portal; EX:sign-in, sign-up and invitation; I8 | Cổng khách, phòng duyệt, đăng nhập, đăng ký, lời mời, email và trạng thái đã có tiếng Anh; khu studio, quản trị và marketing vẫn tiếng Việt |
| BRD-07 | P1 | Notification và email branding | verified | email | src/modules/notifications/email.ts | — | AU:register → SMTP | Người gửi luôn là EMAIL_FROM của hệ thống, không giả tên miền khách |
| BRD-08 | P2 ★ | Custom domain portal | blocked_external | — | — | — | — | Cần tên miền và host hỗ trợ nhiều domain |
| BRD-09 | P2 | Template thư viện theo ngành | verified | /w/*/projects/new | src/modules/projects/service.ts | BUILTIN | P1:PRJ-07 | — |
| BRD-10 | P2 | PWA installable | verified | manifest, sw.js | src/app/manifest.ts | — | EX:platform support role | — |

## AUT — Tự động hoá và tích hợp

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AUT-01 | P1 | Rules nhắc hạn đơn giản | verified | /w/*/settings/automation | src/modules/ops/integrations.ts | automationRules | P1:AUT-01 | — |
| AUT-02 | P1 | Job queue bền vững trong MongoDB | verified | /admin/jobs | src/modules/ops/jobs.ts | jobs | PF:reclaims an expired lease; PF:two runners | — |
| AUT-03 | P1 | Job runner không phụ thuộc host luôn thức | verified | POST /api/jobs/run, npm run jobs:run | src/modules/ops/handlers.ts | jobs | EB:CSRF, hostile | — |
| AUT-04 | P1 | Inbound webhook framework | verified | POST /api/webhooks/* | src/modules/ops/integrations.ts | webhookEvents | MN:inbound: bad signature | — |
| AUT-05 | P2 ★ | Outbound webhook theo workspace | verified | /w/*/settings/integrations | src/modules/ops/integrations.ts | webhookEndpoints | MN:outbound: signed; TN:refuses non-public | — |
| AUT-06 | P2 | API key và API có scope | verified | /w/*/settings/integrations | src/modules/ops/integrations.ts | apiKeys | MN:API keys are hashed; ES:API key and calendar | — |
| AUT-07 | P2 | Calendar integration | blocked_external | — | — | — | — | Đồng bộ 2 chiều cần OAuth consent của Google. Đã có feed ICS riêng (PRJ-08) |
| AUT-08 | P2 | Google Drive reference/import | blocked_external | — | — | — | — | Cần OAuth Drive được Google duyệt phạm vi |
| AUT-09 | P2 | Zapier/Make qua webhook | implemented_unverified | docs/API.md | src/modules/ops/integrations.ts | — | MN:outbound: signed | Tài liệu payload có; chưa thử với tài khoản Zapier/Make thật |
| AUT-10 | P2 ★ | Service credits và gói productized | verified | /w/*/invoices?tab=retainers | src/modules/time/service.ts, src/modules/requests/service.ts | serviceCreditLedger | OP:AUT-10; MN:retainer spends | — |

## AIX — AI tuỳ chọn, không làm dependency cho sản phẩm cốt lõi

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| AIX-01 | P2 ★ | Tóm tắt phản hồi theo version | blocked_external | phòng duyệt | src/modules/ai/service.ts | aiDrafts | OP:summary cites only | Đã kiểm hợp đồng với máy chủ giả; gọi Anthropic thật cần API key |
| AIX-02 | P2 ★ | Chuyển phản hồi thành task nháp | blocked_external | phòng duyệt | src/modules/ai/service.ts | aiDrafts, tasks | OP:summary cites only | Như AIX-01 |
| AIX-03 | P2 | Kiểm tra brief thiếu thông tin | blocked_external | /w/*/requests/* | src/modules/ai/service.ts | aiDrafts | OP:brief questions | Như AIX-01 |
| AIX-04 | P2 | Soạn cập nhật tiến độ/email | blocked_external | /w/*/projects/*/discussion | src/modules/ai/service.ts | aiDrafts | OP:progress drafts | Như AIX-01 |
| AIX-05 | P2 | Tìm kiếm trợ lý trong workspace | blocked_external | /w/*/ask | src/modules/ai/service.ts | — | OP:progress drafts | Như AIX-01 |
| AIX-06 | P2 | Transcript video qua adapter | not_started | — | — | — | — | Chưa chọn nhà cung cấp phiên âm; chưa viết adapter |
| AIX-07 | P2 | AI quota và spend cap | verified | /w/*/settings/integrations | src/modules/ai/service.ts | aiUsage | OP:AIX-07 | — |
| AIX-08 | P2 | Không có API thì sản phẩm vẫn đầy đủ luồng chính | verified | — | src/lib/env.ts | — | OP:AIX-07; CR | Mặc định AI_PROVIDER=none, mọi luồng chính chạy đủ |

## ADM — Quản trị SaaS, hỗ trợ và chống lạm dụng

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| ADM-01 | P0 | Platform admin tách workspace owner | verified | /admin | src/modules/billing/service.ts | users.platformRoles | EB:SaaS order; EX:platform support role | — |
| ADM-02 | P0 | Quản lý workspace và trạng thái dịch vụ | verified | /admin/workspaces | src/modules/admin/service.ts | workspaces | P1:ADM-02 | — |
| ADM-03 | P0 ★ | Đối soát mua gói và cấp entitlement | verified | /admin/billing | src/modules/billing/service.ts | saasPayments | MN:wrong amount; EB:SaaS order | — |
| ADM-04 | P0 | Audit thao tác quản trị | verified | /admin/audit | src/modules/ops/events.ts | auditEvents | P1:ADM-02 | — |
| ADM-05 | P1 | Support ticket và lịch sử xử lý | verified | /support, /admin/support | src/modules/admin/service.ts | supportTickets | P1:ADM-05 | — |
| ADM-06 | P1 | Support access tạm thời | verified | /w/*/settings/data | src/modules/admin/service.ts | supportGrants | P1:ADM-02 | — |
| ADM-07 | P1 | Feature flags và cấu hình rollout | verified | /admin/system | src/modules/admin/service.ts | featureFlags | P1:ADM-05 | — |
| ADM-08 | P1 | Abuse report và xử lý nội dung | verified | /admin/support | src/modules/admin/service.ts | abuseReports | P1:ADM-05 | — |
| ADM-09 | P1 | Payment reconciliation console | verified | /admin/billing | src/modules/billing/service.ts | saasPayments | MN:wrong amount; MN:refund cannot | — |
| ADM-10 | P1 | Provider capability và quota console | implemented_unverified | /admin/providers | src/modules/admin/service.ts | — | CR | Hiện đủ/thiếu cấu hình; số quota provider thật cần tài khoản |
| ADM-11 | P1 | Email suppression và delivery failures | verified | /admin/providers | src/modules/notifications/email.ts | emailSuppressions | P1:ADM-05; AU:reports what the server | — |
| ADM-12 | P2 | Thông báo hệ thống và maintenance mode | verified | /admin/system | src/modules/admin/service.ts | announcements, systemState | P1:ADM-05 | — |

## SEC — Bảo mật, dữ liệu và độ tin cậy

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SEC-01 | P0 | Validation và DTO allowlist | verified | — | src/lib/validate.ts | — | TN:drops operators; EB:CSRF, hostile | — |
| SEC-02 | P0 | CSRF, origin và cookie security | verified | — | src/lib/guard.ts, src/lib/jwt.ts | — | EB:CSRF; AU:rejects tampering; EA:sessions: list | — |
| SEC-03 | P0 | XSS và rich text policy | verified | — | src/proxy.ts | — | EB:CSRF, hostile; P1:VID-10 | — |
| SEC-04 | P0 | Durable rate limiting | verified | — | src/lib/guard.ts | rateLimits | P1:WEB-05 | — |
| SEC-05 | P0 | Secret management và log redaction | verified | — | src/lib/log.ts | — | MN:T30; SE; AU:is a JWE | — |
| SEC-06 | P0 | Private data caching policy | verified | — | src/proxy.ts, src/lib/api.ts | — | ES:SEO: sitemap; TN:T21 | — |
| SEC-07 | P0 | Idempotency và concurrency | verified | — | src/lib/guard.ts, src/lib/db.ts | idempotencyRecords | PF:T09b; MN:concurrent allocations; MN:confirm grants | — |
| SEC-08 | P0 | Safe error handling | verified | — | src/lib/errors.ts | — | TN:T01; ES:SEO: sitemap | — |
| SEC-09 | P1 | Backup và restore drill | verified | CLI | src/modules/ops/backup.ts | mọi collection | RS:T26 | Đã diễn tập trên MongoDB local; Atlas chưa |
| SEC-10 | P1 | Retention, soft delete và purge | in_progress | job | src/modules/ops/handlers.ts | — | P1:TEN-11 | Dọn dữ liệu vận hành đã chạy; thời hạn giữ chứng từ và xoá media của workspace đã đóng cần chủ dự án duyệt |
| SEC-11 | P1 | Export và xoá dữ liệu theo scope | verified | /account/data, /w/*/clients/* | src/modules/auth/service.ts, src/modules/clients/service.ts | — | OP:SEC-11; EX:personal data download | — |
| SEC-12 | P1 | Dependencies và asset licenses | verified | CLI | scripts/check-licenses.mjs | — | LI | npm audit: 0 lỗ hổng (01/12/2026) |
| SEC-13 | P1 | Accessibility và keyboard support | verified | toàn hệ thống | — | — | ER:keyboard only; CR | axe + bàn phím; chưa thử với trình đọc màn hình thật |
| SEC-14 | P1 | Health/readiness và incident tools | verified | /api/health, /api/ready | src/app/api/ready | — | ES:SEO: sitemap; PF:T27 | — |
| SEC-15 | P1 | Security event và anomaly logs | verified | /admin/audit | src/lib/guard.ts | securityEvents | P2:SEC-15 | — |
| SEC-16 | P2 | SSO/SCIM và IP policies doanh nghiệp | blocked_external | — | — | — | — | Cần IdP doanh nghiệp để kiểm chứng; không dựng màn hình giả |

## OPS — Vận hành, triển khai và chất lượng sản phẩm

| ID | Ưu tiên | Yêu cầu | Trạng thái | Màn hình | Service / code | Dữ liệu | Bằng chứng | Dependency / giới hạn |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| OPS-01 | P0 | Local setup tái lập | verified | README.md | package-lock.json | — | CR | Clone sạch không .env: npm ci, typecheck, build, 116 test qua (01/12/2026) |
| OPS-02 | P0 | Seed demo có chủ đích | verified | npm run db:seed | scripts/seed.ts | — | CR | Từ chối chạy khi APP_ENV=production; không bao giờ gửi thư |
| OPS-03 | P0 | GitLab CI checks | blocked_external | .gitlab-ci.yml | .gitlab-ci.yml | — | — | Các lệnh trong pipeline đã chạy local; pipeline trên GitLab chưa chạy vì chưa push |
| OPS-04 | P0 | Render deployment full stack | blocked_external | render.yaml | render.yaml | — | — | Chủ dự án yêu cầu chưa deploy. Build với heap 460 MB qua khi bỏ kiểm kiểu; RAM build đo được 2,8 GB, host free có thể không đủ, xem DEPLOY_FREE |
| OPS-05 | P0 | Atlas index/bootstrap migration | verified | npm run db:migrate | src/lib/migrations.ts | migrations | RS:T26 | MongoDB 8 replica set local; Atlas chưa chạy |
| OPS-06 | P0 | Cloudinary setup có khả năng kiểm chứng | blocked_external | npm run spike:cloudinary | scripts/spike-cloudinary.ts | — | — | Cần CLOUDINARY_* |
| OPS-07 | P0 | Trạng thái UI hoàn chỉnh | verified | toàn hệ thống | src/components/ui | — | CR; ER:T07 | — |
| OPS-08 | P1 | Structured logs và request correlation | verified | — | src/lib/log.ts | — | MN:T30 | — |
| OPS-09 | P1 | Performance budget và đo thật | verified | docs/UI_CHECKLIST.md | scripts/perf.mjs | — | PE | Đo local, điều kiện ghi kèm; chưa đo trên host thật |
| OPS-10 | P1 | Release, rollback và migration compatibility | implemented_unverified | docs/OPERATIONS.md | src/lib/migrations.ts | — | — | Quy trình viết xong; chưa có lần phát hành thật để thử rollback |
| OPS-11 | P1 | Integration smoke tests sau deploy | blocked_external | — | — | — | — | Chỉ chạy được sau khi deploy |
| OPS-12 | P1 | Runbook cho quota/provider outage | verified | docs/OPERATIONS.md | src/modules/ops/handlers.ts | — | PF:T27; AU:reports what the server | — |
| OPS-13 | P1 | Cost và upgrade thresholds | verified | docs/COST_AND_LIMITS.md | src/modules/billing/entitlements.ts | usageCounters | PF:concurrent reservations | — |
| OPS-14 | P2 | Data portability và migration host | verified | CLI | src/modules/ops/backup.ts | — | RS:T26 | — |
