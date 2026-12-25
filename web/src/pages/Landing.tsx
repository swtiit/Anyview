import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/Brand";
import { CodeBlock } from "@/components/common";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";

const Stage = lazy(() => import("@/components/Stage"));
const Kinds = lazy(() => import("@/components/Kinds"));
const Playground = lazy(() => import("@/components/Playground"));
const REPO = "https://github.com/swtiit/Anyview";
const VIEW = location.host.replace(/^anyview\./, "xem."); // where shared links live on the deployed site

const ERRORS: Record<string, string> = {
  "huy-dang-nhap": "Bạn đã huỷ đăng nhập Google. Bấm nút đăng nhập để thử lại.",
  "phien-dang-nhap-loi": "Phiên đăng nhập bị gián đoạn (có thể do mở nhiều tab). Thử đăng nhập lại.",
  "google-tu-choi": "Google chưa xác nhận được đăng nhập. Thử lại sau ít phút.",
  "email-chua-xac-minh": "Email Google này chưa được xác minh. Xác minh email trong tài khoản Google rồi thử lại.",
  "bi-khoa": "Tài khoản này đã bị khoá vì vi phạm quy định sử dụng.",
  "chua-cai-google": "Đăng nhập bằng Google đang tạm tắt.",
  "link-het-han": "Link đăng nhập đã dùng rồi hoặc quá 10 phút. Tạo link mới trên máy chủ.",
};

const H2 = "font-display text-[clamp(1.6rem,3.5vw,3rem)] leading-[1.25] font-light tracking-[-.045em] text-balance";
const LINK = "rounded-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";

export default function Landing({ signedIn = false, error }: { signedIn?: boolean; error?: string }) {
  const [code] = useState(() => new URLSearchParams(location.search).get("loi")); // kept: the address is cleaned below
  useEffect(() => { if (code) history.replaceState(null, "", "/"); }, [code]);
  useEffect(() => { document.title = "Anyview – Thả file vào, gửi link đi"; }, []);
  const ways = useQuery({ queryKey: ["ways"], queryFn: () => api<{ google: boolean }>("auth/ways"), staleTime: Infinity, enabled: !signedIn });
  const msg = (code && ERRORS[code]) || error;
  const google = !signedIn && !ways.isPending && ways.data?.google !== false;
  const closed = !signedIn && ways.data?.google === false;

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-20 bg-background/95">
        <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-6 px-5 md:px-10">
          <Brand />
          <nav aria-label="Mục trên trang" className="ml-4 hidden gap-6 text-sm text-muted-foreground md:flex">
            <a className={LINK} href="#loai-file">Loại file</a>
            <a className={LINK} href="#link">Link</a>
            <a className={LINK} href="#dong-lenh">Dòng lệnh</a>
            <a className={LINK} href="#gioi-han">Giới hạn</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button asChild variant="ghost" size="sm"><a href={REPO}>GitHub</a></Button>
            {signedIn ? <Button asChild size="sm" className="rounded-full px-4"><Link to="/">Trang của tôi</Link></Button> : google && <Button asChild size="sm" className="rounded-full px-4"><a href="/api/auth/google">Đăng nhập</a></Button>}
          </div>
        </div>
      </header>

      <main>
        <section className="relative -mt-14 flex min-h-[max(100svh,680px)] overflow-hidden">
          <Suspense fallback={null}><Stage /></Suspense>
          <div className="pointer-events-none relative mx-auto flex w-full max-w-[1320px] flex-col px-5 pt-28 pb-[max(22rem,46svh)] md:px-10 lg:justify-center lg:pt-14 lg:pb-14 [&_:is(a,p)]:pointer-events-auto">
            <h1 className="font-display text-[clamp(2.35rem,5.4vw,5rem)] leading-[1.18] font-light tracking-[-.06em]">Thả file vào,<br />gửi link đi</h1>
            <p className="mt-6 max-w-[25rem] text-lg leading-relaxed text-muted-foreground">Trang HTML, Markdown, bảng CSV hay file React mà AI viết cho bạn. Người nhận bấm link là xem được, không cần tài khoản.</p>
            <div className="mt-8 flex flex-wrap gap-2.5">
              {signedIn && <Button asChild size="lg" className="h-12 rounded-full px-7 text-base"><Link to="/">Tải file lên<ArrowRight /></Link></Button>}
              {google && <Button asChild size="lg" className="h-12 rounded-full px-7 text-base"><a href="/api/auth/google">Đăng nhập bằng Google<ArrowRight /></a></Button>}
              <Button asChild size="lg" variant={closed ? "default" : "outline"} className="h-12 rounded-full px-7 text-base"><a href="#thu">Sửa thử file mẫu</a></Button>
            </div>
            {msg && <p role="alert" className="mt-6 flex w-fit max-w-md gap-2 rounded-md border bg-card px-3 py-2 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{msg}</p>}
            {closed && <p className="mt-6 max-w-[25rem] text-sm text-muted-foreground">Anyview đang tạm đóng đăng nhập. Các link đã gửi vẫn mở xem được bình thường.</p>}
            {google && <p className="mt-6 max-w-[26rem] text-[13px] text-muted-foreground">Lần đầu đăng nhập, tài khoản được tạo tự động; Anyview chỉ lấy tên, email và ảnh đại diện Google. Đăng nhập là bạn đồng ý với <a className="font-medium text-foreground underline underline-offset-3" href="/quy-dinh.html">quy định sử dụng</a>: không đăng trang lừa đảo, giả mạo, mã độc hay nội dung vi phạm pháp luật.</p>}
          </div>
        </section>

        <Suspense fallback={<div className="h-[300vh]" />}><Kinds /></Suspense>

        <div className="mx-auto max-w-[1320px]">
        <section id="thu" className="scroll-mt-14 pt-24 md:px-10 md:pt-36">
          <h2 className={cn(H2, "rise max-w-4xl px-5 pb-10 md:px-0 md:pb-14")}>Thử ngay ở đây. <span className="block text-muted-foreground">Sửa bên trái, trang bên phải đổi theo.</span></h2>
          <div className="overflow-hidden border-y md:rounded-xl md:border-x"><Suspense fallback={<div className="h-[720px] bg-card lg:h-[500px]" />}><Playground /></Suspense></div>
          <p className="px-5 pt-4 text-[13px] text-muted-foreground md:px-0">Nội dung bạn gõ ở lại trong trình duyệt, không gửi lên máy chủ.</p>
        </section>

        <LinkStates />

        <section id="dong-lenh" className="grid scroll-mt-14 border-t lg:grid-cols-2">
          <div className="px-5 pt-20 pb-10 md:px-10 lg:py-28">
            <h2 className={cn(H2, "rise")}>AI viết xong thì tự đăng luôn. <span className="block text-muted-foreground">Bạn chỉ nhận link.</span></h2>
            <p className="mt-5 max-w-md leading-relaxed text-muted-foreground">Nối Anyview với Claude Code, Cursor hoặc VS Code qua MCP, hay gọi thẳng bằng <span className="font-mono text-sm text-foreground">curl</span>. Khoá API đăng và thay được trang, nhưng không xoá được trang và không đổi được mật khẩu link.</p>
            {signedIn && <Button asChild variant="outline" className="mt-6"><Link to="/ket-noi">Tạo khoá API</Link></Button>}
          </div>
          <div className="min-w-0 space-y-8 border-t bg-card px-5 py-10 md:px-10 lg:border-t-0 lg:border-l lg:py-28">
            <div>
              <h3 className="mb-2.5 text-sm font-medium">Nối Claude Code, chạy một lần</h3>
              <CodeBlock className="bg-background" copied="Đã sao chép. Nhớ thay phần av_… bằng khoá của bạn." text={`claude mcp add --scope user --transport http anyview ${location.origin}/mcp --header "Authorization: Bearer av_KHOÁ_CỦA_BẠN"`} />
              <p className="mt-2.5 text-[13px] text-muted-foreground">Rồi nhắn: “Đăng file bao-cao.html lên Anyview và gửi tôi link”.</p>
            </div>
            <div>
              <h3 className="mb-2.5 text-sm font-medium">Hoặc đăng từ script</h3>
              <CodeBlock className="bg-background" copied="Đã sao chép. Nhớ thay phần av_… bằng khoá của bạn." text={`curl -X POST ${location.origin}/api/pages \\\n  -H "Authorization: Bearer av_KHOÁ_CỦA_BẠN" \\\n  --data-binary @bao-cao.html`} />
              <p className="mt-2.5 text-[13px] text-muted-foreground">Kết quả trả về có “url” là link để gửi.</p>
            </div>
          </div>
        </section>

        <section className="border-t px-5 py-20 md:px-10 md:py-28">
          <h2 className={cn(H2, "rise max-w-4xl")}>Trang của người khác chạy trong hộp kín. <span className="block text-muted-foreground">Mã trong đó không với tới tài khoản của bạn hay trang nào khác.</span></h2>
          <div className="mt-12 grid gap-x-12 gap-y-8 leading-relaxed text-muted-foreground md:grid-cols-3">
            <p><strong className="font-medium text-foreground">Tên miền riêng.</strong> Link xem nằm ở <span className="font-mono text-sm break-all">{VIEW}</span>, tách khỏi nơi bạn đăng nhập.</p>
            <p><strong className="font-medium text-foreground">Không cookie, không dữ liệu chung.</strong> Mỗi trang có sandbox riêng. Thứ trang tự lưu sẽ mất khi tải lại.</p>
            <p><strong className="font-medium text-foreground">Có nút báo vi phạm.</strong> Người xem báo được ngay trên trang. Trang lừa đảo hay giả mạo bị gỡ, tài khoản bị khoá.</p>
          </div>
        </section>

        <section id="gioi-han" className="scroll-mt-14 border-t">
          <h2 className={cn(H2, "rise px-5 pt-20 pb-10 md:px-10 md:pt-28 md:pb-14")}>Miễn phí, trong chừng này.</h2>
          <dl className="grid grid-cols-2 border-t lg:grid-cols-4">
            {[["10 MB", "mỗi trang"], ["100 MB", "mỗi tài khoản"], ["200", "trang mỗi tài khoản"], ["30", "lần tải lên mỗi ngày"]].map(([n, of], i) => (
              <div key={of} className={cn("flex flex-col-reverse justify-end gap-2 px-5 py-8 md:px-10", i % 2 === 1 && "border-l", i > 1 && "border-t lg:border-t-0", i === 2 && "lg:border-l")}>
                <dt className="text-sm text-muted-foreground">{of}</dt><dd className="font-display text-3xl font-light tracking-tight md:text-5xl">{n}</dd>
              </div>
            ))}
          </dl>
        </section>
        </div>
      </main>

      <footer className="overflow-hidden">
        <div className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-x-6 gap-y-3 px-5 py-8 text-sm text-muted-foreground md:px-10">
          <span className="mr-auto">Thả file vào, gửi link đi</span>
          <a className={LINK} href={REPO}>GitHub</a>
          <a className={LINK} href="/quy-dinh.html">Quy định sử dụng</a>
        </div>
        <p aria-hidden="true" className="-mb-[.32em] text-center font-display text-[17.5vw] leading-none font-light tracking-[-.07em] text-border select-none">Anyview</p>
      </footer>
    </div>
  );
}

/* ---------- one link, and what its owner can do with it ---------- */
const STATES = [
  { id: "thay", title: "Thay file, giữ nguyên link", note: "Sửa xong tải bản mới lên. Ai đang giữ link sẽ thấy bản mới, và bạn quay lại được 5 bản trước." },
  { id: "khoa", title: "Đặt mật khẩu", note: "Người nhận nhập đúng mật khẩu mới xem được. Đổi hoặc bỏ mật khẩu lúc nào cũng được." },
  { id: "han", title: "Đặt hạn xem", note: "Quá ngày bạn chọn, link tự ngừng mở. Gia hạn thì link cũ dùng tiếp." },
] as const;

function LinkStates() {
  const [on, setOn] = useState<(typeof STATES)[number]["id"]>("thay");
  return (
    <section id="link" className="scroll-mt-14 pt-24 md:pt-36">
      <h2 className={cn(H2, "rise max-w-4xl px-5 pb-10 md:px-10 md:pb-14")}>Gửi rồi vẫn sửa được. <span className="block text-muted-foreground">Link nằm trong tin nhắn, còn quyền vẫn ở bạn.</span></h2>
      <div className="grid border-t lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div role="group" aria-label="Chọn để xem người nhận thấy gì" className="lg:border-r">
          {STATES.map((s) => (
            <button key={s.id} type="button" aria-pressed={s.id === on} onClick={() => setOn(s.id)}
              className={cn("block w-full border-b px-5 py-6 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset md:px-10 lg:last:border-b-0", s.id === on ? "bg-card shadow-[inset_2px_0_var(--foreground)]" : "text-muted-foreground hover:text-foreground")}>
              <span className="block text-lg font-medium">{s.title}</span>
              <span className="mt-1.5 block max-w-md text-[15px] leading-relaxed text-muted-foreground">{s.note}</span>
            </button>
          ))}
        </div>
        {/* A drawing of the recipient's screens, with their real wording; nothing in it can be pressed. */}
        <figure className="flex min-h-[340px] flex-col bg-card max-lg:order-first max-lg:border-b">
          <figcaption className="flex h-11 shrink-0 items-center border-b px-5 font-mono text-[13px]"><span className="truncate">{VIEW}/k7m2xq9dpa</span></figcaption>
          <div className="grid flex-1 place-items-center p-6">
            {on === "thay" ? (
              <ol className="w-full max-w-sm divide-y rounded-lg border bg-background text-sm">
                {[["bao-cao-v3.html", "Đang hiện"], ["bao-cao-v2.html", "Dùng lại được"], ["bao-cao.html", "Dùng lại được"]].map(([f, st], i) => (
                  <li key={f} className={cn("flex items-center justify-between gap-4 px-4 py-3.5", i > 0 && "text-muted-foreground")}><span className="truncate font-mono text-[13px]">{f}</span><span className="shrink-0">{st}</span></li>
                ))}
              </ol>
            ) : (
              <div className="w-full max-w-sm rounded-xl border bg-background p-6">
                <p className="text-xl font-semibold tracking-tight">{on === "khoa" ? "Trang này cần mật khẩu" : "Link này đã hết hạn"}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{on === "khoa" ? "Người gửi đã đặt mật khẩu. Nhập mật khẩu họ gửi cho bạn để xem." : "Nếu bạn vẫn cần xem, hãy nhắn người gửi để họ gia hạn hoặc gửi link mới."}</p>
                {on === "khoa" && <><p className="mt-5 flex h-11 items-center rounded-md border border-input px-3 tracking-[.2em]" aria-hidden="true">••••••••</p><p className="mt-3 flex h-11 items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground">Xem trang</p></>}
              </div>
            )}
          </div>
        </figure>
      </div>
      <p className="border-t px-5 py-5 text-[15px] text-muted-foreground md:px-10">Mỗi link còn có mã QR, mã nhúng vào web khác và số lượt mở.</p>
    </section>
  );
}
