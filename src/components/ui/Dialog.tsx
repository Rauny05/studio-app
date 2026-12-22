"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icon";

/**
 * Native <dialog>: the browser traps focus, blocks the page behind it and
 * returns focus on close. "panel" slides in from the right and fills the
 * screen on a phone. "modal" sits in the centre.
 */
export function Dialog({ kind = "modal", label, title, onClose, footer, children }: {
  kind?: "modal" | "panel";
  label: string;
  title?: ReactNode;
  onClose: () => void;
  footer?: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pressedBackdrop = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className={`ui-dialog ui-dialog-${kind}`}
      aria-label={label}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      // Close only if the press also began outside, so selecting text and
      // letting go over the backdrop doesn't throw away what was typed.
      onPointerDown={(e) => { pressedBackdrop.current = e.target === ref.current; }}
      onClick={(e) => { if (e.target === ref.current && pressedBackdrop.current) onClose(); }}
    >
      <div className="ui-dialog-inner">
        <header className="ui-dialog-head">
          <div className="ui-dialog-title">{title ?? <h2>{label}</h2>}</div>
          <button type="button" className="ui-icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" size={18} /></button>
        </header>
        <div className="ui-dialog-body">{children}</div>
        {footer && <footer className="ui-dialog-foot">{footer}</footer>}
      </div>
    </dialog>
  );
}
