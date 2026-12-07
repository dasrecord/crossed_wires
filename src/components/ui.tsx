"use client";

import Link from "next/link";
import { Cable, X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";

export function Header({ children }: { children?: ReactNode }) {
  return <header className="app-header"><Link className="brand" href="/"><Cable size={26} />Crossed Wires</Link><div className="header-meta">{children ?? <><span className="live-dot" /><span className="hide-mobile">Holiday table, 2026</span></>}</div></header>;
}

export function Modal({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null); const titleId = useId();
  useEffect(() => { const dialog = ref.current; dialog?.showModal(); return () => dialog?.close(); }, []);
  return <dialog ref={ref} className="modal" aria-labelledby={titleId} onCancel={close}>
    <div className="modal-header"><h2 id={titleId}>{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" title="Close" onClick={close}><X size={19} /></button></div>{children}
  </dialog>;
}