"use client";

import Link from "next/link";
import { Suspense, useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Field, FormError, SubmitButton } from "@/components/form";
import { login } from "../actions";

export default function LoginPage() {
  const [state, action] = useActionState(login, undefined);
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold">Log in</h1>
        <p className="text-sm text-muted">Welcome back to Echelon Commerce.</p>
      </div>
      <FormError message={state?.error} />
      <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state?.values?.email} error={state?.fieldErrors?.email} />
      <Field label="Password" name="password" type="password" autoComplete="current-password" error={state?.fieldErrors?.password} />
      <Suspense>
        <NextField />
      </Suspense>
      <SubmitButton>Log in</SubmitButton>
      <p className="text-center text-sm text-muted">
        New here?{" "}
        <Suspense fallback={<Link href="/signup" className="font-medium text-brand-bright hover:text-brand-soft">Create an account</Link>}>
          <AltLink path="/signup" label="Create an account" />
        </Suspense>
      </p>
    </form>
  );
}

function NextField() {
  const next = useSearchParams().get("next");
  return next ? <input type="hidden" name="next" value={next} /> : null;
}

function AltLink({ path, label }: { path: string; label: string }) {
  const next = useSearchParams().get("next");
  return (
    <Link href={next ? `${path}?next=${encodeURIComponent(next)}` : path} className="font-medium text-brand-bright hover:text-brand-soft">
      {label}
    </Link>
  );
}
