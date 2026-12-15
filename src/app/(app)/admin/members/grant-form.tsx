"use client";

import { useActionState, useState } from "react";
import { FormError, SubmitButton } from "@/components/form";
import { grantAccess } from "./actions";

const DURATIONS = [
  ["1", "1 month"],
  ["3", "3 months"],
  ["6", "6 months"],
  ["12", "12 months"],
  ["custom", "Custom"],
  ["forever", "No end date"],
] as const;

export function GrantForm() {
  const [state, action] = useActionState(grantAccess, undefined);
  const [duration, setDuration] = useState("1");
  const err = (k: string) => state?.fieldErrors?.[k];
  return (
    <form action={action} className="grid gap-4 sm:grid-cols-2">
      <FormError message={state?.error} />
      <div className="flex flex-col gap-1.5">
        <label htmlFor="g-email" className="text-[13px] text-muted">
          Their email
        </label>
        <input id="g-email" name="email" type="email" defaultValue={state?.values?.email} key={state?.values?.email} placeholder="winner@example.com" className="input" required />
        {err("email") && <span className="text-xs text-danger">{err("email")}</span>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="g-plan" className="text-[13px] text-muted">
          What they get
        </label>
        <select id="g-plan" name="plan" defaultValue="commerce" className="input">
          <option value="commerce">Echelon Dashboard</option>
          <option value="course">Echelon Course</option>
          <option value="bundle">All-Access (both)</option>
          <option value="circle">Inner Circle</option>
        </select>
      </div>
      <fieldset className="flex flex-col gap-2 sm:col-span-2">
        <legend className="mb-1.5 text-[13px] text-muted">For how long</legend>
        <div className="flex flex-wrap gap-2">
          {DURATIONS.map(([v, l]) => (
            <label
              key={v}
              className={`flex min-h-[40px] cursor-pointer items-center rounded-full border px-3.5 text-[13px] font-medium ${
                duration === v ? "border-brand-bright/40 bg-brand/16 text-brand-soft" : "border-white/9 text-muted hover:bg-white/5"
              }`}
            >
              <input type="radio" name="duration" value={v} checked={duration === v} onChange={() => setDuration(v)} className="sr-only" />
              {l}
            </label>
          ))}
        </div>
        {duration === "custom" && (
          <div className="flex max-w-[220px] flex-col gap-1.5">
            <label htmlFor="g-months" className="text-[13px] text-muted">
              Number of months
            </label>
            <input id="g-months" name="customMonths" type="number" min={1} max={120} className="input" required />
            {err("customMonths") && <span className="text-xs text-danger">{err("customMonths")}</span>}
          </div>
        )}
      </fieldset>
      <div className="flex flex-col gap-1.5 sm:col-span-2">
        <label htmlFor="g-note" className="text-[13px] text-muted">
          Note (optional)
        </label>
        <input id="g-note" name="note" defaultValue={state?.values?.note} placeholder="December Discord giveaway" className="input" maxLength={200} />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton className="btn btn-primary">Give free access</SubmitButton>
      </div>
    </form>
  );
}
