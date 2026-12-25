import { Component } from "react";
import { Button } from "@/components/ui/button";
import { tr } from "@/lib/i18n";

// After a new release an open tab still asks for the previous release's files. A fresh load fixes that; the note in
// sessionStorage keeps a file that is really broken from reloading the tab for ever.
const RELOADED = "treo.reloaded";
export function reloadOnce() {
  try {
    if (Date.now() - Number(sessionStorage.getItem(RELOADED)) < 30_000) return false;
    sessionStorage.setItem(RELOADED, String(Date.now()));
  } catch { return false; }
  location.reload();
  return true;
}

export class Crash extends Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main role="alert" className="grid h-full place-items-center px-4">
        <div className="max-w-sm text-center">
          <h1 className="text-lg font-semibold">{tr("Màn hình này gặp lỗi", "Something broke on this screen")}</h1>
          <p className="mt-1.5 mb-4 text-sm text-muted-foreground">{tr("Các trang và link của bạn không bị ảnh hưởng. Tải lại thường là hết. Nếu vẫn lỗi, báo người quản lý Anyview.", "Your pages and links are not affected. Reloading usually fixes it. If it doesn't, tell whoever runs this Anyview.")}</p>
          <Button onClick={() => location.reload()}>{tr("Tải lại trang", "Reload")}</Button>
        </div>
      </main>
    );
  }
}
