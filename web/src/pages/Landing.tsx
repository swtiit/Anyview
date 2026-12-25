import { lazy, Suspense, useEffect, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Brand } from "@/components/Brand";
import { CodeBlock } from "@/components/common";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { OTHER, setLang, TERMS, tr } from "@/lib/i18n";

const Stage = lazy(() => import("@/components/Stage"));
const Kinds = lazy(() => import("@/components/Kinds"));
const Playground = lazy(() => import("@/components/Playground"));
const REPO = "https://github.com/swtiit/Anyview";
const VIEW = location.host.replace(/^anyview\./, "xem."); // where shared links live on the deployed site

const ERRORS: Record<string, string> = {
  "huy-dang-nhap": tr("Bạn đã huỷ đăng nhập Google. Bấm nút đăng nhập để thử lại.", "You cancelled the Google sign-in. Press the sign-in button to try again."),
  "phien-dang-nhap-loi": tr("Phiên đăng nhập bị gián đoạn (có thể do mở nhiều tab). Thử đăng nhập lại.", "The sign-in was interrupted (several open tabs can cause this). Try signing in again."),
  "google-tu-choi": tr("Google chưa xác nhận được đăng nhập. Thử lại sau ít phút.", "Google couldn't confirm the sign-in. Try again in a few minutes."),
  "email-chua-xac-minh": tr("Email Google này chưa được xác minh. Xác minh email trong tài khoản Google rồi thử lại.", "This Google email isn't verified. Verify it in your Google account, then try again."),
  "bi-khoa": tr("Tài khoản này đã bị khoá vì vi phạm quy định sử dụng.", "This account was suspended for breaking the terms of use."),
  "chua-cai-google": tr("Đăng nhập bằng Google đang tạm tắt.", "Signing in with Google is switched off for now."),
  "link-het-han": tr("Link đăng nhập đã dùng rồi hoặc quá 10 phút. Tạo link mới trên máy chủ.", "This sign-in link was already used or is more than 10 minutes old. Create a new one on the server."),
};

const H2 = "font-display text-[clamp(1.6rem,3.5vw,3rem)] leading-[1.25] font-light tracking-[-.045em] text-balance";
const LINK = "rounded-sm outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50";

export default function Landing({ signedIn = false, error }: { signedIn?: boolean; error?: string }) {
  const [code] = useState(() => new URLSearchParams(location.search).get("loi")); // kept: the address is cleaned below
  useEffect(() => { if (code) history.replaceState(null, "", "/"); }, [code]);
  useEffect(() => { document.title = tr("Anyview – Thả file vào, gửi link đi", "Anyview – Drop a file, send a link"); }, []);
  const ways = useQuery({ queryKey: ["ways"], queryFn: () => api<{ google: boolean }>("auth/ways"), staleTime: Infinity, enabled: !signedIn });
  const msg = (code && ERRORS[code]) || error;
  const google = !signedIn && !ways.isPending && ways.data?.google !== false;
  const closed = !signedIn && ways.data?.google === false;

  return (
    <div className="min-h-full">
      <header className="sticky top-0 z-20 bg-background/95">
        <div className="mx-auto flex h-14 max-w-[1320px] items-center gap-6 px-5 md:px-10">
          <Brand />
          <nav aria-label={tr("Mục trên trang", "On this page")} className="ml-4 hidden gap-6 text-sm text-muted-foreground md:flex">
            <a className={LINK} href="#loai-file">{tr("Loại file", "File types")}</a>
            <a className={LINK} href="#link">Link</a>
            <a className={LINK} href="#dong-lenh">{tr("Dòng lệnh", "Command line")}</a>
            <a className={LINK} href="#gioi-han">{tr("Giới hạn", "Limits")}</a>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="ghost" size="sm" lang={OTHER.lang} onClick={() => setLang(OTHER.lang)}>{OTHER.name}</Button>
            <Button asChild variant="ghost" size="sm" className="hidden sm:inline-flex"><a href={REPO}>GitHub</a></Button>
            {signedIn ? <Button asChild size="sm" className="rounded-full px-4"><Link to="/">{tr("Trang của tôi", "My pages")}</Link></Button> : google && <Button asChild size="sm" className="rounded-full px-4"><a href="/api/auth/google">{tr("Đăng nhập", "Sign in")}</a></Button>}
          </div>
        </div>
      </header>

      <main>
        <section className="relative -mt-14 flex min-h-[max(100svh,680px)] overflow-hidden">
          <Suspense fallback={null}><Stage /></Suspense>
          <div className="pointer-events-none relative mx-auto flex w-full max-w-[1320px] flex-col px-5 pt-28 pb-[max(22rem,46svh)] md:px-10 lg:justify-center lg:pt-14 lg:pb-14 [&_:is(a,p)]:pointer-events-auto">
            <h1 className="font-display text-[clamp(2.35rem,5.4vw,5rem)] leading-[1.18] font-light tracking-[-.06em]">{tr("Thả file vào,", "Drop a file,")}<br />{tr("gửi link đi", "send a link")}</h1>
            <p className="mt-6 max-w-[25rem] text-lg leading-relaxed text-muted-foreground">{tr("Trang HTML, Markdown, bảng CSV hay file React mà AI viết cho bạn. Người nhận bấm link là xem được, không cần tài khoản.", "HTML, Markdown, CSV tables, or the React file an AI wrote for you. The recipient clicks the link and sees it, no account needed.")}</p>
            <div className="mt-8 flex flex-wrap gap-2.5">
              {signedIn && <Button asChild size="lg" className="h-12 rounded-full px-7 text-base"><Link to="/">{tr("Tải file lên", "Upload a file")}<ArrowRight /></Link></Button>}
              {google && <Button asChild size="lg" className="h-12 rounded-full px-7 text-base"><a href="/api/auth/google">{tr("Đăng nhập bằng Google", "Sign in with Google")}<ArrowRight /></a></Button>}
              <Button asChild size="lg" variant={closed ? "default" : "outline"} className="h-12 rounded-full px-7 text-base"><a href="#thu">{tr("Sửa thử file mẫu", "Try a sample file")}</a></Button>
            </div>
            {msg && <p role="alert" className="mt-6 flex w-fit max-w-md gap-2 rounded-md border bg-card px-3 py-2 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{msg}</p>}
            {closed && <p className="mt-6 max-w-[25rem] text-sm text-muted-foreground">{tr("Anyview đang tạm đóng đăng nhập. Các link đã gửi vẫn mở xem được bình thường.", "Signing in to Anyview is closed for now. Links already sent still open as usual.")}</p>}
            {google && <p className="mt-6 max-w-[26rem] text-[13px] text-muted-foreground">{tr("Lần đầu đăng nhập, tài khoản được tạo tự động; Anyview chỉ lấy tên, email và ảnh đại diện Google. Đăng nhập là bạn đồng ý với ", "Your account is created the first time you sign in; Anyview only takes your name, email and picture from Google. By signing in you agree to the ")}<a className="font-medium text-foreground underline underline-offset-3" href={TERMS}>{tr("quy định sử dụng", "terms of use")}</a>{tr(": không đăng trang lừa đảo, giả mạo, mã độc hay nội dung vi phạm pháp luật.", ": no scams, impersonation, malware or illegal content.")}</p>}
          </div>
        </section>

        <Suspense fallback={<div className="h-[300vh]" />}><Kinds /></Suspense>

        <div className="mx-auto max-w-[1320px]">
        <section id="thu" className="scroll-mt-14 pt-24 md:px-10 md:pt-36">
          <h2 className={cn(H2, "rise max-w-4xl px-5 pb-10 md:px-0 md:pb-14")}>{tr("Thử ngay ở đây. ", "Try it right here. ")}<span className="block text-muted-foreground">{tr("Sửa bên trái, trang bên phải đổi theo.", "Edit on the left, the page on the right follows.")}</span></h2>
          <div className="overflow-hidden border-y md:rounded-xl md:border-x"><Suspense fallback={<div className="h-[720px] bg-card lg:h-[500px]" />}><Playground /></Suspense></div>
          <p className="px-5 pt-4 text-[13px] text-muted-foreground md:px-0">{tr("Nội dung bạn gõ ở lại trong trình duyệt, không gửi lên máy chủ.", "What you type stays in your browser and is never sent to the server.")}</p>
        </section>

        <LinkStates />

        <section id="dong-lenh" className="grid scroll-mt-14 border-t lg:grid-cols-2">
          <div className="px-5 pt-20 pb-10 md:px-10 lg:py-28">
            <h2 className={cn(H2, "rise")}>{tr("AI viết xong thì tự đăng luôn. ", "Your AI writes it, then publishes it. ")}<span className="block text-muted-foreground">{tr("Bạn chỉ nhận link.", "All you get is the link.")}</span></h2>
            <p className="mt-5 max-w-md leading-relaxed text-muted-foreground">{tr("Nối Anyview với Claude Code, Cursor hoặc VS Code qua MCP, hay gọi thẳng bằng ", "Connect Anyview to Claude Code, Cursor or VS Code over MCP, or call it directly with ")}<span className="font-mono text-sm text-foreground">curl</span>{tr(". Khoá API đăng và thay được trang, nhưng không xoá được trang và không đổi được mật khẩu link.", ". An API key can publish and replace pages, but it can't delete them or change a link's password.")}</p>
            {signedIn && <Button asChild variant="outline" className="mt-6"><Link to="/ket-noi">{tr("Tạo khoá API", "Create an API key")}</Link></Button>}
          </div>
          <div className="min-w-0 space-y-8 border-t bg-card px-5 py-10 md:px-10 lg:border-t-0 lg:border-l lg:py-28">
            <div>
              <h3 className="mb-2.5 text-sm font-medium">{tr("Nối Claude Code, chạy một lần", "Connect Claude Code, run once")}</h3>
              <CodeBlock className="bg-background" copied={tr("Đã sao chép. Nhớ thay phần av_… bằng khoá của bạn.", "Copied. Remember to put your own key in place of av_…")} text={tr(`claude mcp add --scope user --transport http anyview ${location.origin}/mcp --header "Authorization: Bearer av_KHOÁ_CỦA_BẠN"`, `claude mcp add --scope user --transport http anyview ${location.origin}/mcp --header "Authorization: Bearer av_YOUR_KEY"`)} />
              <p className="mt-2.5 text-[13px] text-muted-foreground">{tr("Rồi nhắn: “Đăng file bao-cao.html lên Anyview và gửi tôi link”.", "Then say: “Publish report.html to Anyview and give me the link”.")}</p>
            </div>
            <div>
              <h3 className="mb-2.5 text-sm font-medium">{tr("Hoặc đăng từ script", "Or publish from a script")}</h3>
              <CodeBlock className="bg-background" copied={tr("Đã sao chép. Nhớ thay phần av_… bằng khoá của bạn.", "Copied. Remember to put your own key in place of av_…")} text={tr(`curl -X POST ${location.origin}/api/pages \\\n  -H "Authorization: Bearer av_KHOÁ_CỦA_BẠN" \\\n  --data-binary @bao-cao.html`, `curl -X POST ${location.origin}/api/pages \\\n  -H "Authorization: Bearer av_YOUR_KEY" \\\n  --data-binary @report.html`)} />
              <p className="mt-2.5 text-[13px] text-muted-foreground">{tr("Kết quả trả về có “url” là link để gửi.", "The “url” in the answer is the link to send.")}</p>
            </div>
          </div>
        </section>

        <section className="border-t px-5 py-20 md:px-10 md:py-28">
          <h2 className={cn(H2, "rise max-w-4xl")}>{tr("Trang của người khác chạy trong hộp kín. ", "Other people's pages run in a sealed box. ")}<span className="block text-muted-foreground">{tr("Mã trong đó không với tới tài khoản của bạn hay trang nào khác.", "Their code can't reach your account or any other page.")}</span></h2>
          <div className="mt-12 grid gap-x-12 gap-y-8 leading-relaxed text-muted-foreground md:grid-cols-3">
            <p><strong className="font-medium text-foreground">{tr("Tên miền riêng.", "A separate domain.")}</strong>{tr(" Link xem nằm ở ", " Shared links live on ")}<span className="font-mono text-sm break-all">{VIEW}</span>{tr(", tách khỏi nơi bạn đăng nhập.", ", apart from where you sign in.")}</p>
            <p><strong className="font-medium text-foreground">{tr("Không cookie, không dữ liệu chung.", "No cookies, no shared data.")}</strong>{tr(" Mỗi trang có sandbox riêng. Thứ trang tự lưu sẽ mất khi tải lại.", " Each page has its own sandbox. Whatever a page stores is gone on reload.")}</p>
            <p><strong className="font-medium text-foreground">{tr("Có nút báo vi phạm.", "A report button.")}</strong>{tr(" Người xem báo được ngay trên trang. Trang lừa đảo hay giả mạo bị gỡ, tài khoản bị khoá.", " Viewers can report a page right on it. Scams and impersonation are taken down and the account is suspended.")}</p>
          </div>
        </section>

        <section id="gioi-han" className="scroll-mt-14 border-t">
          <h2 className={cn(H2, "rise px-5 pt-20 pb-10 md:px-10 md:pt-28 md:pb-14")}>{tr("Miễn phí, trong chừng này.", "Free, up to here.")}</h2>
          <dl className="grid grid-cols-2 border-t lg:grid-cols-4">
            {[["10 MB", tr("mỗi trang", "per page")], ["100 MB", tr("mỗi tài khoản", "per account")], ["200", tr("trang mỗi tài khoản", "pages per account")], ["30", tr("lần tải lên mỗi ngày", "uploads a day")]].map(([n, of], i) => (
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
          <span className="mr-auto">{tr("Thả file vào, gửi link đi", "Drop a file, send a link")}</span>
          <a className={LINK} href={REPO}>GitHub</a>
          <a className={LINK} href={TERMS}>{tr("Quy định sử dụng", "Terms of use")}</a>
        </div>
        <p aria-hidden="true" className="-mb-[.32em] text-center font-display text-[17.5vw] leading-none font-light tracking-[-.07em] text-border select-none">Anyview</p>
      </footer>
    </div>
  );
}

/* ---------- one link, and what its owner can do with it ---------- */
const STATES = [
  { id: "thay", title: tr("Thay file, giữ nguyên link", "Replace the file, keep the link"), note: tr("Sửa xong tải bản mới lên. Ai đang giữ link sẽ thấy bản mới, và bạn quay lại được 5 bản trước.", "Upload the corrected version. Everyone who has the link sees the new one, and you can go back to any of the last 5.") },
  { id: "khoa", title: tr("Đặt mật khẩu", "Set a password"), note: tr("Người nhận nhập đúng mật khẩu mới xem được. Đổi hoặc bỏ mật khẩu lúc nào cũng được.", "The recipient needs the right password to see the page. Change or remove it whenever you like.") },
  { id: "han", title: tr("Đặt hạn xem", "Set an end date"), note: tr("Quá ngày bạn chọn, link tự ngừng mở. Gia hạn thì link cũ dùng tiếp.", "After the day you choose, the link stops opening. Extend it and the same link works again.") },
] as const;

function LinkStates() {
  const [on, setOn] = useState<(typeof STATES)[number]["id"]>("thay");
  return (
    <section id="link" className="scroll-mt-14 pt-24 md:pt-36">
      <h2 className={cn(H2, "rise max-w-4xl px-5 pb-10 md:px-10 md:pb-14")}>{tr("Gửi rồi vẫn sửa được. ", "Sent, and still yours to change. ")}<span className="block text-muted-foreground">{tr("Link nằm trong tin nhắn, còn quyền vẫn ở bạn.", "The link is in their inbox. The controls stay with you.")}</span></h2>
      <div className="grid border-t lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div role="group" aria-label={tr("Chọn để xem người nhận thấy gì", "Choose what the recipient sees")} className="lg:border-r">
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
                {[[tr("bao-cao-v3.html", "report-v3.html"), tr("Đang hiện", "Live now")], [tr("bao-cao-v2.html", "report-v2.html"), tr("Dùng lại được", "Can be restored")], [tr("bao-cao.html", "report.html"), tr("Dùng lại được", "Can be restored")]].map(([f, st], i) => (
                  <li key={f} className={cn("flex items-center justify-between gap-4 px-4 py-3.5", i > 0 && "text-muted-foreground")}><span className="truncate font-mono text-[13px]">{f}</span><span className="shrink-0">{st}</span></li>
                ))}
              </ol>
            ) : (
              <div className="w-full max-w-sm rounded-xl border bg-background p-6">
                <p className="text-xl font-semibold tracking-tight">{on === "khoa" ? tr("Trang này cần mật khẩu", "This page needs a password") : tr("Link này đã hết hạn", "This link has expired")}</p>
                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{on === "khoa" ? tr("Người gửi đã đặt mật khẩu. Nhập mật khẩu họ gửi cho bạn để xem.", "The sender set a password. Enter the one they gave you to see the page.") : tr("Nếu bạn vẫn cần xem, hãy nhắn người gửi để họ gia hạn hoặc gửi link mới.", "If you still need the page, ask the sender to extend the link or send a new one.")}</p>
                {on === "khoa" && <><p className="mt-5 flex h-11 items-center rounded-md border border-input px-3 tracking-[.2em]" aria-hidden="true">••••••••</p><p className="mt-3 flex h-11 items-center justify-center rounded-md bg-primary text-sm font-medium text-primary-foreground">{tr("Xem trang", "View page")}</p></>}
              </div>
            )}
          </div>
        </figure>
      </div>
      <p className="border-t px-5 py-5 text-[15px] text-muted-foreground md:px-10">{tr("Mỗi link còn có mã QR, mã nhúng vào web khác và số lượt mở.", "Every link also comes with a QR code, an embed code for other websites and a view count.")}</p>
    </section>
  );
}
