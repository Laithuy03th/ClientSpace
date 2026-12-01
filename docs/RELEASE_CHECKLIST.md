# Nghiệm thu phát hành

## Trước demo công khai

- [x] P0 đã verified, hoặc blocker được công khai (2 P0 chờ GitLab và host, xem ma trận)
- [x] Không có hành động chết trong luồng khách (E2E T28, crawl)
- [x] Không rò tenant, media, bí mật trong test và bundle
- [x] Không có thanh toán giả; AI và push tắt khi chưa cấu hình
- [x] Sao lưu và khôi phục đã diễn tập (local)
- [x] Cloudinary spike đạt bằng tài khoản thật (dev, 01/12/2026)
- [ ] Google OAuth callback đạt bằng tài khoản thật
- [ ] SMTP thật gửi được, không vào thư rác
- [ ] Pipeline GitLab xanh
- [ ] Deploy và smoke test sau deploy
- [ ] Chủ dự án cho phép deploy

## Trước khi nhận tiền khách thật

- [ ] Chủ dự án duyệt giá, điều khoản, quyền riêng tư (đang là bản mẫu)
- [ ] Chủ dự án quyết định thời hạn lưu chứng từ, biên bản và media (SEC-10)
- [ ] Quyền sử dụng thương mại của host, database, media, email
- [ ] Hạ tầng không ngủ, có sao lưu theo lịch, đã khôi phục thử trên Atlas
- [ ] Tài khoản nhận tiền và quy trình đối soát có người phụ trách
- [ ] Người thật thử trên iPhone và Android; trình đọc màn hình
- [ ] Rà soát bảo mật độc lập
- [ ] Trang marketing chỉ nói những gì đã verified

## Chặn mở bán

Bất kỳ điều nào sau đây: rò dữ liệu giữa hai studio; URL media riêng tư mở được khi chưa đăng nhập; duyệt nhầm phiên bản; tiền ghi nhận hai lần; không khôi phục được; bí mật trong bundle hoặc log.

## Theo ưu tiên

Số liệu sống ở [FEATURE_MATRIX.md](FEATURE_MATRIX.md). Không gọi là “hoàn thành” khi còn dòng `not_started`, `in_progress`, `implemented_unverified` hoặc `blocked_external`.
