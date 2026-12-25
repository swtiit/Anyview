// What the start screen shows being turned into pages. Written for that screen; nothing here is anybody's data.
import { tr } from "@/lib/i18n";

const VI = [
  {
    kind: "table", label: "CSV", file: "chi-phi-da-lat.csv",
    text: `Khoản,Loại,Thành tiền
Xe khách khứ hồi,Đi lại,2400000
Phòng 2 đêm,Chỗ ở,1800000
Lẩu gà lá é,Ăn uống,520000
Thuê 2 xe máy,Đi lại,600000
Vé vườn hoa,Tham quan,400000
Bánh căn sáng,Ăn uống,160000
Cà phê,Ăn uống,195000
Dâu mang về,Quà,300000
`,
  },
  {
    kind: "html", label: "HTML", file: "thiep-tan-gia.html",
    text: `<!doctype html>
<html lang="vi">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Mời tân gia</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid;
    align-content: center; padding: 2rem 2.5rem;
    box-sizing: border-box; background: #b3261e; color: #fff3d6;
    font: 1.05rem/1.6 Georgia, serif }
  h1 { font-size: 3.2rem; line-height: 1.05; margin: 0 0 1rem }
  p { margin: 0 0 1rem; max-width: 26rem }
  button { justify-self: start; font: inherit; color: #b3261e;
    background: #fff3d6; border: 0; padding: .6rem 1.2rem }
</style>
<h1>Nhà mới,<br>mời cơm</h1>
<p>Trưa chủ nhật, 11 giờ. Có bún chả, có sân cho trẻ con chạy.</p>
<button onclick="this.textContent = 'Hẹn gặp nhé!'">Tôi sẽ đến</button>
</html>
`,
  },
  {
    kind: "md", label: "Markdown", file: "bien-ban-hop.md",
    text: `# Biên bản họp nhóm

Chốt lịch ra mắt và chia việc tuần này.

## Đã quyết

- Ra mắt **thứ Năm**, không dời nữa
- Bỏ phần đăng ký qua email

## Việc tuần này

| Việc | Hạn |
| --- | --- |
| Viết trang hướng dẫn | Thứ Ba |
| Thử trên điện thoại | Thứ Tư |

- [x] Mua tên miền
- [ ] Gửi link cho khách xem trước
`,
  },
  {
    kind: "react", label: "React", file: "chia-tien.jsx",
    text: `import { useState } from "react";

export default function ChiaTien() {
  const [tong, setTong] = useState(520000);
  const [nguoi, setNguoi] = useState(4);
  const moi = Math.ceil(tong / nguoi / 1000) * 1000;
  const o = { font: "inherit", padding: 8, width: "100%", boxSizing: "border-box" };
  return (
    <main style={{ font: "16px system-ui", padding: 28, maxWidth: 340 }}>
      <h1 style={{ margin: "0 0 20px" }}>Chia tiền ăn</h1>
      <label>Tổng hoá đơn
        <input style={o} type="number" value={tong}
          onChange={(e) => setTong(+e.target.value)} />
      </label>
      <p><label>{nguoi} người
        <input style={o} type="range" min="1" max="12" value={nguoi}
          onChange={(e) => setNguoi(+e.target.value)} />
      </label></p>
      <p style={{ fontSize: 34, fontWeight: 700, margin: 0 }}>
        {moi.toLocaleString("vi")} đ</p>
      <p style={{ margin: 0 }}>mỗi người</p>
    </main>
  );
}
`,
  },
] as const;

const EN = [
  {
    kind: "table", label: "CSV", file: "trip-costs.csv",
    text: `Item,Type,Cost
Return coach,Travel,96
Room for 2 nights,Stay,72
Hotpot dinner,Food,21
2 motorbikes,Travel,24
Flower garden,Sights,16
Breakfasts,Food,7
Coffee,Food,8
Strawberries,Gifts,12
`,
  },
  {
    kind: "html", label: "HTML", file: "housewarming.html",
    text: `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Housewarming</title>
<style>
  body { margin: 0; min-height: 100vh; display: grid;
    align-content: center; padding: 2rem 2.5rem;
    box-sizing: border-box; background: #b3261e; color: #fff3d6;
    font: 1.05rem/1.6 Georgia, serif }
  h1 { font-size: 3.2rem; line-height: 1.05; margin: 0 0 1rem }
  p { margin: 0 0 1rem; max-width: 26rem }
  button { justify-self: start; font: inherit; color: #b3261e;
    background: #fff3d6; border: 0; padding: .6rem 1.2rem }
</style>
<h1>New home,<br>come eat</h1>
<p>Sunday lunch, 11 am. There will be bun cha, and a yard for the kids to run in.</p>
<button onclick="this.textContent = 'See you there!'">I'll be there</button>
</html>
`,
  },
  {
    kind: "md", label: "Markdown", file: "team-meeting.md",
    text: `# Team meeting

Launch date settled, this week's work shared out.

## Decided

- Launch on **Thursday**, no more delays
- Drop the email sign-up

## This week

| Task | Due |
| --- | --- |
| Write the help page | Tuesday |
| Try it on phones | Wednesday |

- [x] Buy the domain
- [ ] Send the client a preview link
`,
  },
  {
    kind: "react", label: "React", file: "split-bill.jsx",
    text: `import { useState } from "react";

export default function SplitBill() {
  const [total, setTotal] = useState(52);
  const [people, setPeople] = useState(4);
  const box = { font: "inherit", padding: 8, width: "100%", boxSizing: "border-box" };
  return (
    <main style={{ font: "16px system-ui", padding: 28, maxWidth: 340 }}>
      <h1 style={{ margin: "0 0 20px" }}>Split the bill</h1>
      <label>Total
        <input style={box} type="number" value={total}
          onChange={(e) => setTotal(+e.target.value)} />
      </label>
      <p><label>{people} people
        <input style={box} type="range" min="2" max="12" value={people}
          onChange={(e) => setPeople(+e.target.value)} />
      </label></p>
      <p style={{ fontSize: 34, fontWeight: 700, margin: 0 }}>
        \${(total / people).toFixed(2)}</p>
      <p style={{ margin: 0 }}>each</p>
    </main>
  );
}
`,
  },
] as const;

export const SAMPLES = tr(VI, EN);
