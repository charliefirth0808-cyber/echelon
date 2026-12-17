"use client";

import { useFormStatus } from "react-dom";

export function ScanButton({ label, icon }: { label: string; icon?: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button className="btn btn-primary min-h-10" disabled={pending} aria-busy={pending}>
      {icon}
      {pending ? "Checking their store… (up to 30s)" : label}
    </button>
  );
}
