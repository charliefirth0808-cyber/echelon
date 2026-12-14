"use client";

import { useState } from "react";

export function DemoButton({ op, className, children }: { op: "load" | "remove"; className: string; children: React.ReactNode }) {
  const [busy, setBusy] = useState(false);
  return (
    <form method="post" action="/api/demo" onSubmit={() => setBusy(true)}>
      <input type="hidden" name="op" value={op} />
      <button type="submit" className={className} disabled={busy}>
        {busy ? (op === "load" ? "Loading sample stores…" : "Removing…") : children}
      </button>
    </form>
  );
}
