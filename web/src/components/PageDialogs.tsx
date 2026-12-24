import { useEffect, useState } from "react";
import { AlertCircle, Copy, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { copyText } from "@/components/common";
import { Qr } from "@/components/Qr";
import type { Page } from "@/lib/types";

export type Sent = { page: Page; note: string };

// Right after an upload: the link is what the person came for.
export function ShareDialog({ sent, link, onClose, onPassword }: { sent: Sent | null; link: string; onClose: () => void; onPassword: (p: Page) => void }) {
  const page = sent?.page;
  return (
    <Dialog open={!!sent} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Trang đã lên</DialogTitle>
          <DialogDescription>“{page?.name}” đã có link riêng. Gửi link này cho người cần xem, họ không cần tài khoản.</DialogDescription>
        </DialogHeader>
        <div className="flex gap-1.5">
          <output aria-label="Link chia sẻ" className="flex h-10 min-w-0 flex-1 items-center rounded-md border bg-background px-3 font-mono text-sm select-all"><span className="truncate">{link}</span></output>
          <Button size="lg" autoFocus onClick={() => copyText(link)}><Copy />Sao chép</Button>
        </div>
        {link && (
          <div className="flex items-center gap-4">
            <Qr text={link} className="size-28" />
            <div className="grid justify-items-start gap-2 text-[13px] text-muted-foreground">
              <p>Người ngồi cạnh bạn quét mã này bằng camera điện thoại là mở được trang.</p>
              <ShareButton title={page?.name ?? ""} link={link} />
            </div>
          </div>
        )}
        {sent?.note && <p className="text-[13px] text-muted-foreground">{sent.note}</p>}
        {page && page.missingCount > 0 && (
          <p className="rounded-md border border-warn/40 bg-warn-soft p-3 text-[13px]">Trang gọi {page.missingCount} file không được tải lên (ảnh, CSS hoặc JS), người xem có thể thấy thiếu. Xem chi tiết ở tab Thông tin.</p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => page && onPassword(page)}>Đặt mật khẩu</Button>
          <Button variant="outline" onClick={onClose}>Xong</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// The phone's own share sheet (Zalo, Messenger, …). Hidden where the browser has none.
function ShareButton({ title, link }: { title: string; link: string }) {
  if (typeof navigator.share !== "function") return null;
  return <Button variant="outline" size="sm" onClick={() => navigator.share({ title, url: link }).catch(() => { /* closed the sheet */ })}><Share2 />Gửi qua ứng dụng khác</Button>;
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
    if (pw.length < 4) return setErr("Mật khẩu cần ít nhất 4 ký tự.");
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
            <DialogTitle>{page?.hasPass ? "Đổi mật khẩu cho link" : "Đặt mật khẩu cho link"}</DialogTitle>
            <DialogDescription>{page?.hasPass ? "Mật khẩu cũ hết tác dụng ngay. Người đã mở trang trước đó phải nhập mật khẩu mới." : "Người mở link phải nhập đúng mật khẩu mới xem được trang."}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Label htmlFor="link-pw">Mật khẩu</Label>
            <div className="relative">
              <Input id="link-pw" type={show ? "text" : "password"} autoComplete="new-password" value={pw} aria-invalid={!!err} aria-describedby="link-pw-hint link-pw-err" className="pr-16"
                onChange={(e) => { setPw(e.target.value); setErr(""); }} autoFocus />
              <Button type="button" variant="ghost" size="xs" className="absolute top-1.5 right-1.5" aria-pressed={show} onClick={() => setShow((s) => !s)}>{show ? "Ẩn" : "Hiện"}</Button>
            </div>
            {err && <p id="link-pw-err" role="alert" className="flex gap-1.5 text-[13px] text-destructive"><AlertCircle className="mt-0.5 size-3.5" />{err}</p>}
            <p id="link-pw-hint" className="text-[13px] text-muted-foreground">Ít nhất 4 ký tự. Gửi mật khẩu qua kênh khác với link (gọi điện, tin nhắn riêng), để ai nhặt được link cũng không mở được.</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Huỷ</Button>
            <Button disabled={busy}>{busy ? "Đang lưu…" : "Lưu mật khẩu"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
