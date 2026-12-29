"use client";

import { useEffect, useRef } from "react";
import { FOCUS } from "@/components/glass";

/** Button + modal that holds the upload / chat / JSON workspace. */
export function AddDataDialog({ defaultOpen = false, children }: { defaultOpen?: boolean; children: React.ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (defaultOpen) dialog.current?.showModal();
  }, [defaultOpen]);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={`inline-flex min-h-10 shrink-0 items-center rounded-full bg-orange-500 px-3 text-sm sm:px-4 font-semibold text-zinc-950 transition hover:bg-orange-400 ${FOCUS}`}
      >
        + Data
      </button>
      <dialog
        ref={dialog}
        // a click on the backdrop lands on the dialog element itself
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
        className="m-auto max-h-[90dvh] w-[min(44rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl bg-transparent p-0 text-slate-900 backdrop:bg-black/60 backdrop:backdrop-blur-sm"
      >
        <div className="relative">
          <form method="dialog" className="absolute right-3 top-3 z-10">
            <button
              aria-label="Tutup"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-900/10 text-lg text-slate-700 hover:bg-slate-900/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
            >
              ×
            </button>
          </form>
          {children}
        </div>
      </dialog>
    </>
  );
}
