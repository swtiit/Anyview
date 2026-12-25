export function Brand({ className = "" }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2 text-lg font-extrabold tracking-tight ${className}`}>
      <span aria-hidden="true" className="size-5 rounded-[4px] border-2 border-t-[6px] border-brand bg-sun dark:bg-transparent" />Anyview
    </span>
  );
}
