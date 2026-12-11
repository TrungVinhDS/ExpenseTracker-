# ExpenseTracker

Telegram bot ghi chi tiêu bằng tiếng Việt. Chạy trên 1 Cloudflare Worker, lưu D1, phân loại bằng Jev (`typesafe/jev`).

- Nhắn: `Ăn phở 45k, cafe 30k` → bot tách 2 giao dịch, Jev phân loại.
- Confidence ≥ 0.85: tự lưu. 0.60–0.84: hỏi xác nhận. < 0.60: chọn danh mục bằng nút.
- Lệnh: `/today`, `/month`, `/undo`, `/dashboard`.
- Dashboard: `GET /d?key=<DASHBOARD_KEY>`, 1 trang HTML, xem được trên điện thoại.

## Cấu trúc

```
src/index.ts       route /tg, /d; luồng xử lý; command; callback
src/parser.ts      tách giao dịch, số tiền, ngày (không AI)
src/jev.ts         gọi Jev, ngưỡng confidence
src/categories.ts  danh mục cố định
src/db.ts          SQL
src/telegram.ts    Bot API
src/dashboard.ts   HTML dashboard
migrations/        schema D1
test/              vitest
```

## Deploy lần đầu

```sh
npm install
npx wrangler login
npx wrangler d1 create expense-db          # dán database_id vào wrangler.jsonc
npx wrangler d1 migrations apply expense-db --remote
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET   # chuỗi ngẫu nhiên
npx wrangler secret put DASHBOARD_KEY             # chuỗi ngẫu nhiên khác
npx wrangler deploy
```

Đăng ký webhook (thay `<TOKEN>`, `<WORKER>`, `<SECRET>`):

```sh
curl "https://api.telegram.org/bot<TOKEN>/setWebhook" \
  -d "url=https://<WORKER>.workers.dev/tg" \
  -d "secret_token=<SECRET>" \
  -d 'allowed_updates=["message","callback_query"]'
```

Lấy ID Telegram: nhắn bot bất kỳ câu nào, bot trả về ID. Chạy `npx wrangler secret put OWNER_TELEGRAM_ID` và nhập ID đó. Từ đây bot chỉ trả lời bạn.

## CI/CD

Push lên `main`: GitHub Actions chạy typecheck và test, rồi apply migration D1 và deploy (`.github/workflows/deploy.yml`). Pull request: chỉ chạy test. Không dùng Docker: Worker chạy trên runtime của Cloudflare.

Repo cần 2 secret: `CLOUDFLARE_ACCOUNT_ID` và `CLOUDFLARE_API_TOKEN` (template "Edit Cloudflare Workers" + quyền Account › D1 › Edit).

## Test

```sh
npm test
```

## Backup

```sh
npx wrangler d1 export expense-db --remote --output backup.sql
```

Không commit `.dev.vars` và token.
