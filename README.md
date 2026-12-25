# Anyview

> **English:** Upload a file (HTML, Markdown, CSV, React…) and get a link to send; the recipient needs no account. The app, the viewer's screens and the server's messages are in Vietnamese and English. The rest of this file is in Vietnamese.

Đưa một file lên (HTML, Markdown, CSV, React…), nhận một link để gửi người khác xem. Người nhận không cần tài khoản.

- App: https://anyview.hoasitom.io.vn
- Link xem: `https://xem.hoasitom.io.vn/<id>`

## Tính năng

- Đăng nhập Google (tắt được, khi đó chỉ chủ app vào); mỗi người chỉ thấy trang của mình.
- Tải lên file `.html`, cả thư mục hoặc file `.zip` (ảnh, CSS, JS, font đi kèm được gộp vào; nhiều trang liên kết nhau vẫn bấm qua lại được), hoặc dán thẳng nội dung.
- Tự chuyển Markdown (có Mermaid), CSV/TSV, JSON, React `.jsx`/`.tsx`, ảnh và mã nguồn thành trang xem được. Việc chuyển chạy trong trình duyệt; trang React và Mermaid tải thư viện từ CDN khi mở.
- Sửa nội dung ngay trong app, thay file mà giữ nguyên link, xem và dùng lại 5 bản trước.
- Mật khẩu, hạn dùng, mã QR, mã nhúng và số lượt mở cho từng link.
- Khoá API để đăng và thay trang từ `curl`, hoặc từ Claude Code, Cursor, VS Code qua MCP (`/mcp`). Hướng dẫn nằm ở trang `/ket-noi` trong app.
- Người xem bấm "Báo vi phạm"; chủ app gỡ trang, khoá tài khoản ở trang Quản trị (số liệu, mọi trang, tài khoản, nhật ký thao tác).
- Hạn mức: 10 MB/trang, 100 MB và 200 trang/tài khoản, 30 lần tải lên/ngày, tổng 9 GB.
- Tiếng Việt và tiếng Anh: theo ngôn ngữ trình duyệt, đổi được ở menu tài khoản, trang giới thiệu và các màn của trang xem.

Trang tải lên chạy trong sandbox với origin riêng: không đọc được trang khác, cookie hay app nào cùng tên miền.
`localStorage` và cookie của trang vẫn gọi được nhưng chỉ nằm trong bộ nhớ, tải lại là mất.

## Cấu trúc

| Thư mục | Nội dung |
|---|---|
| `web/` | Giao diện: React 19, Vite, TypeScript, Tailwind 4, shadcn/ui, TanStack Query/Table, Recharts. Build ra `admin/public/`. |
| `admin/` | API (`/api/*`), đăng nhập Google, quản trị. Migration trong `admin/migrations/`. |
| `xem/` | Trả trang HTML cho người nhận, màn nhập mật khẩu, form báo vi phạm. |
| `shared/` | Dùng chung: ký cookie, hạn mức, đếm số lần thử, đoạn script chèn vào trang trong sandbox, chọn ngôn ngữ. |
| `server/` | Chạy `admin` và `xem` trong một process Node: SQLite thay D1, thư mục thay R2, sao lưu. Không có dependency. |
| `deploy/` | Dockerfile và compose cho VPS. |

`admin` và `xem` viết theo kiểu Cloudflare Workers (`fetch(req, env, ctx)`) nhưng từ bản này chỉ chạy và kiểm thử trên Node. Bản Workers cuối cùng là commit `7123e11`.

Chữ hiện cho người dùng viết cả hai ngôn ngữ ngay tại chỗ dùng: `tr("Việt", "English")` trong `web/src` (`lib/i18n.ts`), `t("Việt", "English")` ở máy chủ (`shared/lang.js`).

## Chạy trên máy

Cần Node 24+.

```bash
npm --prefix web ci && npm run build
APP_ORIGIN=http://localhost:8790 VIEW_ORIGIN=http://127.0.0.1:8790 PORT=8790 DATA_DIR=./data \
  SESSION_SECRET=thu VIEW_SECRET=thu OWNER_EMAILS=chu@example.com DEV_LOGIN=1 npm start
```

Mở http://localhost:8790/api/auth/dev?email=chu@example.com để đăng nhập thử (chỉ chạy khi `DEV_LOGIN=1` và host là `localhost`).

Test cần cả hai bộ thư viện:

```bash
npm --prefix web ci && npm ci --ignore-scripts && npm test
```

## Deploy lên VPS

Máy cần Docker, Traefik và một Cloudflare Tunnel trỏ hai tên miền vào Traefik.

```
~/production/anyview/
├── src/          mã nguồn (rsync từ repo)
├── compose.yml   bản sao của deploy/compose.yml
├── env           secret, chmod 600
└── data/         anyview.db, pages/, backups/
```

`env`:

```
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
SESSION_SECRET=<openssl rand -hex 32>
VIEW_SECRET=<openssl rand -hex 32>
OWNER_EMAILS=<email chủ app, cách nhau bằng dấu phẩy>
```

Tuỳ chọn `MIN_FREE_GB` (mặc định 5): ổ đĩa còn ít hơn chừng này thì ngừng nhận file mới.

Để trống `GOOGLE_CLIENT_SECRET` là tắt đăng nhập Google. Khi đó chủ app (email đầu trong `OWNER_EMAILS`) vào bằng link dùng một lần, hạn 10 phút:

```bash
docker exec anyview-web node server/login-link.js
```

Muốn bật Google: điền secret, và trong Google Cloud Console thêm redirect URI `<APP_ORIGIN>/api/auth/callback`.

```bash
docker compose up -d --build
```

- `cf-connecting-ip` được dùng để giới hạn số lần thử mật khẩu, nên chỉ được cho request đi qua tunnel vào (nhãn `ipallowlist` trong compose).
- Sao lưu hằng đêm bằng cron: `docker exec anyview-web node server/backup.js`. Giữ 14 bản trong `data/backups/`; cách khôi phục ghi ở đầu `server/backup.js`. Các bản này nằm cùng ổ đĩa với dữ liệu.
- Muốn quay về bản cũ hơn có cấu trúc dữ liệu khác thì khôi phục cả dữ liệu từ bản sao lưu trước lúc nâng cấp, đừng chỉ đổi mã nguồn.

## Tham khảo

Cách làm một số phần được tham khảo từ các dự án mã nguồn mở: [anvilnine/artifacts](https://github.com/anvilnine/artifacts) (MIT, chạy một file JSX), [dinhkarate/9artifacts](https://github.com/dinhkarate/9artifacts) (MIT, MCP không cần thư viện).
Thư viện chuyển đổi: [marked](https://github.com/markedjs/marked), [sucrase](https://github.com/alangpierce/sucrase), [es-module-lexer](https://github.com/guybedford/es-module-lexer), [fflate](https://github.com/101arrowz/fflate) (đều MIT).
