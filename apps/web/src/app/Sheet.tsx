import { useId, useLayoutEffect, useRef, type ReactNode } from "react";
import "../styles/sheet.css";

/**
 * A modal panel: from the bottom on phones, from the right on wider screens. The native dialog keeps focus inside,
 * closes on Escape and hands focus back to whatever opened it.
 */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  // closed while still in the page, so the browser can give focus back
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog ref={ref} className="sheet" aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose(); }}
      onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      <div className="sheet-body">
        <h2 id={id} tabIndex={-1}>{title}</h2>
        {children}
        <button type="button" className="sheet-close" onClick={onClose}>Close</button>
      </div>
    </dialog>
  );
}
