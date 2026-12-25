import { createContext, useCallback, useContext, useRef, useState } from "react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { tr } from "@/lib/i18n";

type Ask = {
  title: string;
  description: React.ReactNode;
  confirmLabel: string;
  destructive?: boolean;
  /** Ask for a reason too; the promise then resolves to the text ("" if left empty). */
  reason?: { label: string; initial?: string };
};
type Confirm = (ask: Ask) => Promise<string | false>;

const Ctx = createContext<Confirm>(async () => false);
export const useConfirm = () => useContext(Ctx);

// One dialog for the whole app: `await confirm({...})` instead of wiring a dialog into every screen.
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [ask, setAsk] = useState<Ask | null>(null);
  const [reason, setReason] = useState("");
  const resolver = useRef<(v: string | false) => void>(() => {});

  const confirm = useCallback<Confirm>((a) => {
    setAsk(a);
    setReason(a.reason?.initial ?? "");
    return new Promise((resolve) => { resolver.current = resolve; });
  }, []);
  const close = (v: string | false) => { resolver.current(v); setAsk(null); };

  return (
    <Ctx.Provider value={confirm}>
      {children}
      <AlertDialog open={!!ask} onOpenChange={(o) => { if (!o) close(false); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{ask?.title}</AlertDialogTitle>
            <AlertDialogDescription>{ask?.description}</AlertDialogDescription>
          </AlertDialogHeader>
          {ask?.reason && (
            <div className="grid gap-2">
              <Label htmlFor="confirm-reason">{ask.reason.label}</Label>
              <Textarea id="confirm-reason" value={reason} maxLength={200} rows={2} onChange={(e) => setReason(e.target.value)} />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel>{tr("Huỷ", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant={ask?.destructive ? "destructive" : "default"}
              onClick={() => close(reason.trim())}
            >
              {ask?.confirmLabel}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Ctx.Provider>
  );
}
