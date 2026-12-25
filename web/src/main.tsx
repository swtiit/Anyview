import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router";
import { ConfirmProvider } from "@/components/confirm";
import { Crash, reloadOnce } from "@/components/Crash";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ApiError } from "@/lib/api";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "@fontsource/unbounded/latin-300.css";
import "@fontsource/unbounded/vietnamese-300.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "@fontsource/jetbrains-mono/vietnamese-400.css";
import { toast } from "sonner";
import App from "./App";
import "./index.css";
import { tr } from "@/lib/i18n";

addEventListener("vite:preloadError", (e) => {
  // Text being written in an open dialog would be lost, so there the person decides when to reload.
  if (document.querySelector("[role=dialog], [role=alertdialog]")) toast.warning(tr("Anyview vừa có bản mới. Chép nội dung đang soạn ra chỗ khác rồi tải lại trang.", "Anyview has just been updated. Copy what you are writing somewhere safe, then reload the page."), { duration: Infinity });
  else if (reloadOnce()) e.preventDefault();
});
const queryClient = new QueryClient({
  defaultOptions: {
    // A 4xx won't fix itself on retry; a dropped connection might.
    queries: { retry: (n, e) => n < 2 && !(e instanceof ApiError && e.status >= 400 && e.status < 500), refetchOnWindowFocus: false, staleTime: 30_000 },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <TooltipProvider delayDuration={300}>
          <ConfirmProvider>
            <Crash><App /></Crash>
          </ConfirmProvider>
          <Toaster position="bottom-right" />
        </TooltipProvider>
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
