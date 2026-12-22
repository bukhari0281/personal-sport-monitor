// Dark base with soft colour glows behind the glass panels.
export function GlassBackdrop({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`relative isolate bg-zinc-950 text-zinc-100 ${className}`}>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
        <div className="absolute -left-32 -top-32 h-[28rem] w-[28rem] rounded-full bg-orange-500/25 blur-[120px]" />
        <div className="absolute -bottom-40 right-0 h-[32rem] w-[32rem] rounded-full bg-indigo-500/25 blur-[140px]" />
        <div className="absolute left-1/2 top-1/3 h-72 w-72 rounded-full bg-emerald-500/10 blur-[120px]" />
      </div>
      {children}
    </div>
  );
}
