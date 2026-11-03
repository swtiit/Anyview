# Anyview

Tải một file HTML lên, nhận một link để gửi người khác xem. Người nhận không cần tài khoản.
(Tên hiển thị trong app hiện vẫn là **Treo**.)

- App: https://chia-se.coloring-worker.workers.dev
- Link xem: `https://xem.coloring-worker.workers.dev/<id>`

## Tính năng

- Đăng nhập Google; mỗi người chỉ thấy trang của mình.
- Tải lên, thay file, xoá một hoặc nhiều trang; cảnh báo khi trang thiếu file đi kèm (ảnh, CSS, JS).
- Mật khẩu và hạn dùng cho từng link.
- Người xem bấm "Báo vi phạm"; chủ app gỡ trang, khoá tài khoản ở trang Quản trị (số liệu, mọi trang, tài khoản, nhật ký thao tác).
- Hạn mức: 10 MB/file, 100 MB và 200 trang/tài khoản, 30 lần tải lên/ngày, tổng 9 GB.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `web/` | Giao diện: React 19, Vite, TypeScript, Tailwind 4, shadcn/ui, TanStack Query/Table, Recharts. Build ra `admin/public/`. |
| `admin/` | Worker `chia-se`: phục vụ giao diện và API (`/api/*`), đăng nhập Google, quản trị. Migration D1 trong `admin/migrations/`. |
| `xem/` | Worker `xem`: trả trang HTML cho người nhận, màn nhập mật khẩu, form báo vi phạm. |
| `shared/` | Hàm dùng chung cho hai Worker: ký cookie, hạn mức, đếm số lần thử. |

Dữ liệu: nội dung trang trong R2 (`treo-pages`, key `p/<id>`), thông tin còn lại trong D1 (`treo-db`).

## Chạy trên máy

Cần Node 22+.

```bash
cd web && npm install && npm run build && cd ..
```

Tạo `admin/.dev.vars`:

```
DEV_LOGIN=1
SESSION_SECRET=<chuỗi ngẫu nhiên>
OWNER_EMAILS=<email của bạn>
```

và `xem/.dev.vars`:

```
VIEW_SECRET=<chuỗi ngẫu nhiên>
```

`DEV_LOGIN=1` bật nút đăng nhập thử, chỉ chạy khi host là `localhost`.

```bash
cd admin && npx wrangler d1 migrations apply treo-db --local --persist-to ../.wrangler/state
npx wrangler dev --port 8787 --persist-to ../.wrangler/state --var VIEW_ORIGIN:http://localhost:8788
```

Mở terminal khác:

```bash
cd xem && npx wrangler dev --port 8788 --persist-to ../.wrangler/state --var APP_ORIGIN:http://localhost:8787 --inspector-port 9231
```

Khi sửa giao diện, chạy `npm run dev` trong `web/` (cổng 5173, tự chuyển `/api` sang 8787).

## Deploy

Secret cần đặt một lần:

- `admin`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SESSION_SECRET`, `OWNER_EMAILS` (email chủ app, cách nhau bằng dấu phẩy)
- `xem`: `VIEW_SECRET`

```bash
cd web && npm run build && cd ..
cd admin && npx wrangler d1 migrations apply treo-db --remote && npx wrangler deploy && cd ..
cd xem && npx wrangler deploy
```
