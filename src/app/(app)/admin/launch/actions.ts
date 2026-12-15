"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin";
import { setLaunched } from "@/lib/launch";

export async function setLaunch(formData: FormData) {
  await requireAdmin();
  const on = formData.get("on") === "true";
  if (on && formData.get("confirm") !== "RELEASE") redirect("/admin/launch?error=confirm");
  await setLaunched(on);
  revalidatePath("/", "layout");
  redirect(`/admin/launch?done=${on ? "live" : "soon"}`);
}
