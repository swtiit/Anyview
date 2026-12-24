export function Brand({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2 text-[17px] font-semibold tracking-tight ${className}`}>
      <span aria-hidden="true" className="size-[18px] rounded-[3px] border-2 border-t-[5px] border-foreground" />Anyview
    </span>
  );
}
