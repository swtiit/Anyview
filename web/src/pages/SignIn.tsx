import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

const ERRORS: Record<string, string> = {
  "huy-dang-nhap": "Bạn đã huỷ đăng nhập Google. Bấm nút bên dưới để thử lại.",
  "phien-dang-nhap-loi": "Phiên đăng nhập bị gián đoạn (có thể do mở nhiều tab). Thử đăng nhập lại.",
  "google-tu-choi": "Google chưa xác nhận được đăng nhập. Thử lại sau ít phút.",
  "email-chua-xac-minh": "Email Google này chưa được xác minh. Xác minh email trong tài khoản Google rồi thử lại.",
  "bi-khoa": "Tài khoản này đã bị khoá vì vi phạm quy định sử dụng.",
  "chua-cai-google": "Trang chưa cài xong đăng nhập Google. Báo người quản lý Treo.",
};

export function Brand({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2 text-[17px] font-semibold tracking-tight ${className}`}>
      <span aria-hidden="true" className="size-[18px] rounded-[3px] border-2 border-t-[5px] border-foreground" />Treo
    </span>
  );
}

export default function SignIn({ error }: { error?: string }) {
  const code = new URLSearchParams(location.search).get("loi");
  if (code) history.replaceState(null, "", "/");
  const msg = (code && ERRORS[code]) || error;
  return (
    <main className="grid min-h-full place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Brand className="mb-8" />
        <h1 className="text-2xl font-semibold tracking-tight">Tải trang HTML lên, nhận link gửi người khác</h1>
        <p className="mt-2 mb-6 text-muted-foreground">Đăng nhập để tải trang lên. Lần đầu đăng nhập, tài khoản được tạo tự động. Người nhận link không cần tài khoản.</p>
        {msg && <p role="alert" className="mb-4 flex gap-2 text-sm text-destructive"><AlertCircle className="mt-0.5 size-4 shrink-0" />{msg}</p>}
        <Button asChild variant="outline" size="lg" className="w-full bg-card">
          <a href="/api/auth/google">
            {/* slop-ok: Google sign-in mark, colours fixed by Google brand rules */}
            <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C1 16.5 0 20.1 0 24s1 7.5 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>
            Đăng nhập bằng Google
          </a>
        </Button>
        <div className="mt-5 space-y-2 text-[13px] text-muted-foreground">
          <p>Mỗi tài khoản được 100 MB, tối đa 200 trang, 30 lần tải lên mỗi ngày. Treo chỉ lấy tên, email và ảnh đại diện Google của bạn.</p>
          <p>Đăng nhập là bạn đồng ý với <a className="text-foreground underline underline-offset-3" href="/quy-dinh.html">quy định sử dụng</a>: không đăng trang lừa đảo, giả mạo, mã độc hay nội dung vi phạm pháp luật.</p>
        </div>
      </div>
    </main>
  );
}
