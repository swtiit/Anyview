import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { lang, setLang, tr, type Lang } from "@/lib/i18n";

// Drawn, not emoji: Windows shows flag emoji as two letters. xem/src/index.js has the same two.
function Flag({ of }: { of: Lang }) {
  return (
    <svg viewBox="0 0 60 40" aria-hidden="true" className="size-auto h-3.5 w-[21px] shrink-0 rounded-[2px]">
      {of === "vi" ? (
        <><path fill="#da251d" d="M0 0h60v40H0z" /><path fill="#ff0" d="m30 8 2.7 8.3h8.7l-7 5.1 2.6 8.3-7-5.1-7 5.1 2.6-8.3-7-5.1h8.7z" /></> // slop-ok: màu quốc kỳ
      ) : (
        <><path fill="#012169" d="M0 0h60v40H0z" /><path stroke="#fff" strokeWidth="8" d="m0 0 60 40M60 0 0 40" /><path stroke="#c8102e" strokeWidth="3" d="m0 0 60 40M60 0 0 40" /><path stroke="#fff" strokeWidth="13" d="M30 0v40M0 20h60" /><path stroke="#c8102e" strokeWidth="8" d="M30 0v40M0 20h60" /></> // slop-ok: màu quốc kỳ
      )}
    </svg>
  );
}

const NAMES: [Lang, string][] = [["vi", "Tiếng Việt"], ["en", "English"]];
export function LangPicker() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="gap-1.5 px-2" aria-label={tr("Ngôn ngữ: Tiếng Việt", "Language: English")}>
          <Flag of={lang} /><span className="hidden sm:inline">{lang.toUpperCase()}</span><ChevronDown className="hidden size-4 text-muted-foreground sm:block" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={lang} onValueChange={(to) => to !== lang && setLang(to as Lang)}>
          {NAMES.map(([l, name]) => <DropdownMenuRadioItem key={l} value={l} lang={l}><Flag of={l} />{name}</DropdownMenuRadioItem>)}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
