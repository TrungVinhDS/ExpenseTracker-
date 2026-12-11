# Expense Tracker Bot – Technical Spec

Cập nhật: 2026-12-11. Spec này mô tả code đang chạy. Khi đổi code, đổi spec trong cùng commit.

## 1. Phạm vi

Telegram bot cho 1 người dùng. Bot nhận chi tiêu bằng tiếng Việt hoặc tiếng Anh, tách giao dịch bằng parser, phân loại bằng Jev, lưu vào D1. Toàn bộ backend chạy trong 1 Cloudflare Worker. Giao diện bot và dashboard dùng tiếng Anh đơn giản.

| Quyết định | Giá trị |
| --- | --- |
| Tiền tệ | VND. Hiển thị `45,000 VND`. Có cột `currency` để mở rộng sau. |
| Ngôn ngữ nhập | Tiếng Việt. Parser nhận thêm `today`, `yesterday`, `and`. |
| Ngôn ngữ giao diện | Tiếng Anh, từ đơn giản. |
| Cơ chế AI | Confidence ≥ 0.85: tự lưu. 0.60–0.84: hỏi xác nhận. < 0.60 hoặc Jev lỗi: chọn danh mục bằng nút. |
| Giao dịch chờ | Giữ lại đến khi người dùng xác nhận. Không tự xóa. Không tính vào báo cáo. |
| Người dùng | 1 người. Chỉ trả lời `OWNER_TELEGRAM_ID`. Bảng vẫn có `user_id`. |
| Timezone | Asia/Ho_Chi_Minh (UTC+7). `occurred_on` lưu ngày VN. `created_at` lưu UTC. |
| Số dư | Số dư ban đầu đặt bằng `/balance 50tr`. Số dư bây giờ = ban đầu + toàn bộ thu − toàn bộ chi (chỉ giao dịch confirmed). |
| Thu nhập | 3 nguồn: Salary, Freelance, Other income. Báo cáo tách theo nguồn. |
| Dashboard | 1 trang HTML tại `/d?key=<DASHBOARD_KEY>`. Không đăng nhập. Ai có link thì xem được. |

**Không có:** REST API `/api/*`, đăng nhập, budget, recurring, OCR, multi-user, ORM, framework.

## 2. Kiến trúc

```
Telegram ──webhook──▶ Worker  POST /tg ──▶ parser ──▶ TypeSafe API (Jev) ──▶ D1
Trình duyệt ─────────▶ Worker  GET  /d?key=… ──▶ D1 ──▶ HTML
```

| Thành phần | Công nghệ | Ghi chú |
| --- | --- | --- |
| Runtime | Cloudflare Workers, TypeScript | Không framework. 2 route: `POST /tg`, `GET /d`. Route khác: 404. |
| Database | D1 `expense-db` | SQL thuần, `?` binding. Migration: `wrangler d1 migrations`. |
| AI | Jev `jev-1.14.0` | Gọi thẳng `https://api.typesafe.ai/v1/systemone`. Không dùng binding Workers AI: đường đó cần credit trả trước của AI Gateway. |
| Bot | Telegram Bot API | Webhook có `secret_token`. `allowed_updates`: `message`, `callback_query`. |
| Test | Vitest | Unit test parser và ngưỡng. Live test Jev chỉ chạy khi có `JEV_API_KEY`. |

| File | Nội dung |
| --- | --- |
| `src/index.ts` | Route, luồng tin nhắn, command, callback |
| `src/parser.ts` | Tách giao dịch, số tiền, ngày |
| `src/jev.ts` | Gọi Jev, ngưỡng confidence |
| `src/categories.ts` | Danh mục cố định, nhãn, `reportLabel` |
| `src/db.ts` | Mọi câu SQL |
| `src/telegram.ts` | Bot API, `esc`, `vnd` |
| `src/dashboard.ts` | HTML dashboard |
| `migrations/0001_init.sql` | Schema |

Secrets (`wrangler secret put`): `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `DASHBOARD_KEY`, `OWNER_TELEGRAM_ID`, `JEV_API_KEY`. Không ghi secret vào `wrangler.jsonc` hoặc repo. Bản sao local nằm trong `.dev.vars` (gitignored).

## 3. Database

4 bảng, xem `migrations/`.

| Bảng | Vai trò |
| --- | --- |
| `users` | 1 dòng cho chủ bot. `opening_balance` = số tiền có sẵn lúc bắt đầu (migration 0002). |
| `transactions` | Giao dịch. `status` = `pending` hoặc `confirmed`. `category` NULL khi chờ chọn. |
| `ai_classifications` | Kết quả Jev: `model`, `predicted`, `confidence`, `probabilities`, `final_category`. AI sai khi `predicted <> final_category`. |
| `bot_updates` | Chống xử lý trùng `update_id` |

Quy tắc: tiền là INTEGER (đồng). `/undo` xóa hẳn. Báo cáo chỉ tính `status = 'confirmed'`.

## 4. Luồng xử lý

### 4.1 Tin nhắn văn bản

1. Header `X-Telegram-Bot-Api-Secret-Token` sai: trả `401`.
2. `INSERT OR IGNORE INTO bot_updates`. Update trùng: trả `200`, dừng.
3. Trả `200`. Các bước sau chạy trong `ctx.waitUntil()`.
4. Chưa đặt `OWNER_TELEGRAM_ID`: trả lời ID người gửi, dừng. Người gửi khác chủ bot: bỏ qua.
5. Tin bắt đầu bằng `/`: chạy command (mục 7). Không gọi AI.
6. Parser tách item. Có số tiền chưa rõ (ví dụ `cafe 30`): hỏi lại, không lưu gì. Không có item: gửi hướng dẫn.
7. Gọi Jev 1 lần cho cả tin nhắn. Gửi kèm giờ nhắn (`local_time`) nếu ngày là hôm nay.
8. Mỗi item: áp ngưỡng, lưu `transactions`, lưu `ai_classifications` nếu Jev trả lời.
9. Trả 1 tin: danh sách item, danh mục, tổng tiền (code cộng). Mỗi item có nút.

| Kết quả | Dòng trong tin | Nút |
| --- | --- | --- |
| auto | `✓ <item> — <tiền>` + danh mục | `Edit: <item>` |
| confirm | `? <item>` + `Guess: <danh mục> (<%>)` | `Yes: <item>`, `Change` |
| pick | `! <item>` + `No category` | `Pick category: <item>` |

### 4.2 Nút bấm

| `callback_data` | Hành động |
| --- | --- |
| `ok:<id>` | Xác nhận danh mục đoán |
| `ed:<id>` | Gửi tin mới: chọn nhóm |
| `g:<id>:<nhóm>` | Đổi tin thành: chọn danh mục trong nhóm |
| `b:<id>` | Quay lại chọn nhóm |
| `c:<id>:<key>` | Lưu danh mục, `status='confirmed'`, ghi `final_category` |
| `x:<id>` | Xóa giao dịch (từ `/undo`) |

Backend kiểm tra giao dịch thuộc chủ bot và `<key>` có trong `categories.ts`.

## 5. Parser

Code thuần, không AI. Output: `{ date, items: [{ description, amount }], ambiguous }`.

- Tách item theo `;`, xuống dòng, ` và `, ` and `, ` + `, và dấu `,` không nằm giữa 2 chữ số.
- Đoạn không có số tiền thì nối vào đoạn sau.
- Số nhỏ không đơn vị cạnh số tiền thật là mô tả (`ăn với 3 người 300k`).
- Ngày: `hôm nay`/`today`, `hôm qua`/`yesterday`, `hôm kia`, `dd/mm`, `dd/mm/yyyy`. `dd/mm` ở tương lai thì lấy năm trước.

| Viết | Kết quả |
| --- | --- |
| `45k`, `45 nghìn`, `45 ngàn`, `45n` | 45000 |
| `15tr`, `15 triệu`, `15m` | 15000000 |
| `1tr5`, `1.5tr`, `1,5 triệu` | 1500000 |
| `2k5` | 2500 |
| `45.000`, `45,000`, `45000đ`, `45000 vnd` | 45000 |
| `30` (không đơn vị, < 1000) | hỏi lại |

Số tiền hợp lệ: > 0 và ≤ 10.000.000.000.

## 6. Phân loại bằng Jev

- 1 tin nhắn = 1 request. Mỗi item là 1 câu hỏi `choice` (`item_0`, `item_1`, …), criteria = mô tả trong `categories.ts`.
- `state`: `message`, `locale`, `local_time` (nếu hôm nay), `items`.
- Chọn bữa khi không ghi rõ: trước 10:30 là sáng, 10:30–15:00 là trưa, sau 17:00 là tối.
- Timeout 8 giây. Lỗi hoặc timeout: mọi item chọn tay. Không mất dữ liệu.
- `choice` không có trong `categories.ts`: xem như confidence < 0.60.
- Giá: $0.042 / 1 triệu token input, output $0.

### Danh mục

| Nhóm | Key |
| --- | --- |
| Food | `food.breakfast`, `food.lunch`, `food.dinner`, `food.party` (nhậu, bia, tiệc), `food.coffee` (không cồn), `food.snack`, `food.groceries` |
| Transport | `transport.fuel`, `transport.ride`, `transport.parking`, `transport.repair` |
| Home | `housing.rent`, `housing.repair` |
| Bills | `utilities.electricity`, `utilities.water`, `utilities.internet`, `utilities.phone` |
| Shopping | `shopping.clothing`, `shopping.electronics`, `shopping.household` |
| Fun | `entertainment.movies`, `entertainment.games`, `entertainment.travel` |
| Health | `health.medicine`, `health.medical` |
| Learning | `education.courses`, `education.books` |
| Personal | `personal.haircut`, `personal.gift`, `personal.other` |
| Income | `income.salary` (lương), `income.freelance` (task freelance, khách trả, dự án), `income.other` (thưởng, hoàn tiền, bán đồ) |
| Investing | `investment.crypto`, `investment.stocks`, `investment.savings` |
| Other | `other.uncategorized` |

Danh mục nhóm `income.*` cho loại `income`. Các danh mục khác cho loại `expense`.

## 7. Command và báo cáo

| Command | Kết quả |
| --- | --- |
| `/start`, `/help` | Hướng dẫn |
| `/today` | Giao dịch hôm nay, tổng chi |
| `/month` | Thu (tách theo nguồn), chi, còn lại tháng này, số dư bây giờ, chi theo nhóm |
| `/balance` | Số dư bây giờ, số dư ban đầu, tổng thu, tổng chi |
| `/balance <số tiền>` | Đặt số dư ban đầu, ví dụ `/balance 50tr` |
| `/undo` | Giao dịch mới nhất + nút `Delete` |
| `/dashboard` | Nút mở dashboard |

Báo cáo theo nhóm (`/month`, dashboard): nhóm Food tách theo từng danh mục (Breakfast, Lunch, Dinner, Party & drinks, …). Các nhóm khác gộp.

Dashboard gồm: Balance now, 4 số (Spent, Income tách theo nguồn, Saved, Per day), Where it went, Waiting, Last 12 months, Recent. HTML render trên server, không JS. Thiết kế: [canvas](https://claude.ai/artifact/4pgQPnkCzQLPzcceEgq1zq).

## 8. Nhắc nhập

Cron `0 14 * * *` (21:00 giờ VN) chạy `scheduled` mỗi ngày. Hôm nay chưa có giao dịch: nhắc nhập. Đã có: gửi số giao dịch và tổng chi hôm nay. Có giao dịch chờ: nhắc chọn danh mục. Đổi giờ: sửa `triggers.crons` trong `wrangler.jsonc` (giờ UTC = giờ VN − 7), rồi deploy.

## 9. Vận hành

- Deploy: push lên `main` là GitHub Actions tự test, migrate D1 và deploy. Deploy tay: xem `README.md`.
- Test: `npm test`. Live test Jev: `JEV_API_KEY=… npx vitest run test/jev.live.test.ts`.
- Backup: `npx wrangler d1 export expense-db --remote --output backup.sql`.
- Một số nhà mạng VN chặn `*.workers.dev`. Bot không bị ảnh hưởng. Dashboard có thể cần WARP hoặc domain riêng.

### Câu hỏi mở

- [ ] Ngưỡng 0.85 / 0.60: kiểm tra lại sau 1–2 tuần bằng `ai_classifications`.
- [ ] Đổi bot token và Jev key (đã lộ trong chat khi setup).

### Sau MVP

`/week`, `/history`, `/export` CSV, budget và cảnh báo, chi phí định kỳ, học từ lần sửa (đưa `predicted <> final_category` gần nhất vào `state`), backup tự động.
