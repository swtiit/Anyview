import { useEffect, useState } from "react";
import { AlertCircle, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyText } from "@/components/common";
import { Qr } from "@/components/Qr";
import type { Page } from "@/lib/types";
import { many, tr } from "@/lib/i18n";

export type Sent = { page: Page; note: string };

// Right after an upload: the link is what the person came for.
export function ShareDialog({ sent, link, onClose, onPassword }: { sent: Sent | null; link: string; onClose: () => void; onPassword: (p: Page) => void }) {
  const page = sent?.page;
  return (
    <Dialog open={!!sent} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{tr("Trang đã lên", "Your page is up")}</DialogTitle>
          <DialogDescription>“{page?.name}{tr("” đã có link riêng. Gửi link này cho người cần xem, họ không cần tài khoản.", "” has its own link. Send it to whoever needs to see the page; they don't need an account.")}</DialogDescription>
        </DialogHeader>
        <div className="flex gap-1.5">
          <output aria-label={tr("Link chia sẻ", "Share link")} className="flex h-10 min-w-0 flex-1 items-center rounded-md border bg-background px-3 font-mono text-sm select-all"><span className="truncate">{link}</span></output>
          <Button size="lg" autoFocus onClick={() => copyText(link)}><Copy />{tr("Sao chép", "Copy")}</Button>
        </div>
        {link && (
          <div className="flex items-center gap-4">
            <Qr text={link} className="size-28" />
            <div className="grid justify-items-start gap-2 text-[13px] text-muted-foreground">
              <p>{tr("Người ngồi cạnh bạn quét mã này bằng camera điện thoại là mở được trang.", "Someone next to you can point their phone camera at this code to open the page.")}</p>
              <ShareButton title={page?.name ?? ""} link={link} />
            </div>
          </div>
        )}
        {sent?.note && <p className="text-[13px] text-muted-foreground">{sent.note}</p>}
        {page && page.missingCount > 0 && (
          <p className="rounded-md border border-warn/40 bg-warn-soft p-3 text-[13px]">{tr("Trang gọi ", "This page asks for ")}{page.missingCount}{tr(" file không được tải lên (ảnh, CSS hoặc JS), người xem có thể thấy thiếu. Xem chi tiết ở tab Thông tin.", ` ${many(page.missingCount, "file that wasn't", "files that weren't")} uploaded (images, CSS or JS), so something may look missing. See the Info tab for details.`)}</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => page && onPassword(page)}>{tr("Đặt mật khẩu", "Set a password")}</Button>
          <Button variant="outline" onClick={onClose}>{tr("Xong", "Done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// The phone's own share sheet (Zalo, Messenger, …). Hidden where the browser has none.
function ShareButton({ title, link }: { title: string; link: string }) {
  if (typeof navigator.share !== "function") return null;
  return <Button variant="outline" size="sm" onClick={() => navigator.share({ title, url: link }).catch(() => { /* closed the sheet */ })}><Share2 />{tr("Gửi qua ứng dụng khác", "Send with another app")}</Button>;
}

export function PasswordDialog({ page, onClose, onSave }: { page: Page | null; onClose: () => void; onSave: (p: Page, pw: string) => Promise<boolean> }) {
  const [pw, setPw] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPw(""); setErr(""); setShow(false); }, [page?.id]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!page) return;
    if (pw.length < 4) return setErr(tr("Mật khẩu cần ít nhất 4 ký tự.", "The password needs at least 4 characters."));
    setBusy(true);
    const ok = await onSave(page, pw);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <Dialog open={!!page} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>{page?.hasPass ? tr("Đổi mật khẩu cho link", "Change the link's password") : tr("Đặt mật khẩu cho link", "Set a password for the link")}</DialogTitle>
            <DialogDescription>{page?.hasPass ? tr("Mật khẩu cũ hết tác dụng ngay. Người đã mở trang trước đó phải nhập mật khẩu mới.", "The old password stops working right away. People who already opened the page must enter the new one.") : tr("Người mở link phải nhập đúng mật khẩu mới xem được trang.", "People opening the link must enter this password to see the page.")}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="link-pw">{tr("Mật khẩu", "Password")}</Label>
            <div className="relative">
              <Input id="link-pw" type={show ? "text" : "password"} autoComplete="new-password" value={pw} aria-invalid={!!err} aria-describedby="link-pw-hint link-pw-err" className="pr-16"
                onChange={(e) => { setPw(e.target.value); setErr(""); }} autoFocus />
              <Button type="button" variant="ghost" size="xs" className="absolute top-1.5 right-1.5" aria-pressed={show} onClick={() => setShow((s) => !s)}>{show ? tr("Ẩn", "Hide") : tr("Hiện", "Show")}</Button>
            </div>
            {err && <p id="link-pw-err" role="alert" className="flex gap-1.5 text-[13px] text-destructive"><AlertCircle className="mt-0.5 size-3.5" />{err}</p>}
            <p id="link-pw-hint" className="text-[13px] text-muted-foreground">{tr("Ít nhất 4 ký tự. Gửi mật khẩu qua kênh khác với link (gọi điện, tin nhắn riêng), để ai nhặt được link cũng không mở được.", "At least 4 characters. Send it some other way than the link (a call, a private message), so that finding the link isn't enough to open it.")}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>{tr("Huỷ", "Cancel")}</Button>
            <Button disabled={busy}>{busy ? tr("Đang lưu…", "Saving…") : tr("Lưu mật khẩu", "Save password")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
