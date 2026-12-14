"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useActionState, useEffect, useState } from "react";
import { Field, FormError, SubmitButton } from "@/components/form";
import { signup } from "../actions";

function DeletedNotice() {
  const deleted = useSearchParams().get("deleted");
  if (!deleted) return null;
  return (
    <p className="rounded-lg border border-line bg-white/5 px-3 py-2 text-sm text-muted">
      Your account and all its data were deleted.
    </p>
  );
}

export default function SignupPage() {
  const [state, action] = useActionState(signup, undefined);
  const [tz, setTz] = useState("");
  useEffect(() => setTz(Intl.DateTimeFormat().resolvedOptions().timeZone), []);
  return (
    <form action={action} className="flex flex-col gap-5" noValidate>
      <div className="flex flex-col gap-1">
        <h1 className="font-display text-2xl font-semibold">Create your account</h1>
        <p className="text-sm text-muted">Connect every store you sell on to one dashboard.</p>
      </div>
      <Suspense>
        <DeletedNotice />
      </Suspense>
      <FormError message={state?.error} />
      <Field label="Name" name="name" autoComplete="name" defaultValue={state?.values?.name} error={state?.fieldErrors?.name} />
      <Field label="Email" name="email" type="email" autoComplete="email" defaultValue={state?.values?.email} error={state?.fieldErrors?.email} />
      <Field
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        hint="At least 10 characters."
        error={state?.fieldErrors?.password}
      />
      <input type="hidden" name="timezone" value={tz} />
      <SubmitButton>Create account</SubmitButton>
      <p className="text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-brand-bright hover:text-brand-soft">
          Log in
        </Link>
      </p>
    </form>
  );
}
