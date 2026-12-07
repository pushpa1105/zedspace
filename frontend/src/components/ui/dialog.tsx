"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";

import { CloseIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

import { Button } from "./button";

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  /** Hide the heading visually (e.g. a search box that speaks for itself). */
  hideTitle?: boolean;
  className?: string;
  children: ReactNode;
}

/**
 * Modal dialog on the native <dialog>: focus trap, Escape and backdrop come from the
 * browser. Children mount only while open, so their data is fetched on demand.
 */
export function Dialog({
  open,
  onClose,
  title,
  hideTitle,
  className,
  children,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onClose={onClose}
      // A click on the backdrop lands on the dialog element itself.
      onClick={(event) => event.target === ref.current && onClose()}
      className={cn(
        "m-auto w-[calc(100%-2rem)] max-w-lg rounded-2xl border bg-surface-raised p-0 text-foreground shadow-overlay",
        className,
      )}
    >
      {open && (
        <div className="grid gap-4 p-6">
          <header
            className={cn("flex items-center justify-between", hideTitle && "sr-only")}
          >
            <h2 id={titleId} className="text-lg font-semibold tracking-tight">
              {title}
            </h2>
            <Button variant="ghost" size="icon" aria-label="Close" onClick={onClose}>
              <CloseIcon />
            </Button>
          </header>
          {children}
        </div>
      )}
    </dialog>
  );
}
