"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";

interface PaywallModalProps {
  open: boolean;
  reason: string;
  onClose: () => void;
}

export function PaywallModal({ open, reason, onClose }: PaywallModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="paywall-modal-title"
      className="rounded-xl border border-slate-200 p-6 max-w-md shadow-xl backdrop:bg-slate-900/50 m-auto"
    >
      <h2 id="paywall-modal-title" className="text-lg font-bold text-slate-900">
        Unlock Tailoring & ATS-Safe Exports
      </h2>
      <p className="text-sm text-slate-600 mt-2">{reason}</p>
      <ul className="mt-4 space-y-1.5 text-xs text-slate-700">
        <li>• 7-Day Trial starting at $2.95 (3 tailorings + 3 exports)</li>
        <li>• Pro ($29/mo or $12/mo annual): 30 tailorings + unlimited exports</li>
        <li>• Cancel anytime in 1 click from your billing portal</li>
      </ul>
      <div className="mt-6 flex justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-sm rounded-md border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
        >
          Not now
        </button>
        <Link
          href="/pricing"
          className="px-4 py-2 text-sm rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700"
        >
          View Plans & Upgrade
        </Link>
      </div>
    </dialog>
  );
}
