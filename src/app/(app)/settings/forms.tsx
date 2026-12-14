"use client";

import { useActionState } from "react";
import { FormError, SubmitButton } from "@/components/form";
import { deleteAccount } from "../../(auth)/actions";
import { updateProfile } from "./actions";

export function ProfileForm({ name, email }: { name: string; email: string }) {
  const [state, action] = useActionState(updateProfile, undefined);
  return (
    <form action={action} className="grid max-w-[640px] gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="p-name" className="text-[13px] text-muted">
          Name
        </label>
        <input id="p-name" name="name" defaultValue={name} className="input" required />
        {state?.fieldErrors?.name && <span className="text-xs text-danger">{state.fieldErrors.name}</span>}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="p-email" className="text-[13px] text-muted">
          Email
        </label>
        <input id="p-email" value={email} readOnly className="input text-muted" />
      </div>
      <div className="sm:col-span-2">
        <SubmitButton className="btn btn-primary">Save</SubmitButton>
      </div>
    </form>
  );
}

export function DeleteAccountForm() {
  const [state, action] = useActionState(deleteAccount, undefined);
  return (
    <form action={action} className="flex max-w-[420px] flex-col gap-3">
      <FormError message={state?.error} />
      <label htmlFor="d-confirm" className="text-[13px] text-muted">
        Type DELETE to confirm
      </label>
      <input id="d-confirm" name="confirm" className="input" autoComplete="off" />
      <SubmitButton className="btn btn-danger self-start">Delete my account</SubmitButton>
    </form>
  );
}
