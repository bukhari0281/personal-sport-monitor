// Shared glass look: translucent surface, hairline border, blur.
export const GLASS =
  "rounded-2xl border border-white/10 bg-white/[0.06] shadow-[0_8px_32px_rgba(0,0,0,0.35)] backdrop-blur-xl";
export const FOCUS = "focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-400";

export function chip(on: boolean) {
  return `min-h-10 shrink-0 whitespace-nowrap rounded-full border px-4 text-sm font-medium transition ${FOCUS} ${
    on
      ? "border-transparent bg-orange-500 text-zinc-950"
      : "border-white/10 bg-white/5 text-zinc-100 hover:bg-white/10"
  }`;
}
