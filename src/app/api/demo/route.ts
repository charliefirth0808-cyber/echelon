import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { loadDemoData, removeDemoData } from "@/lib/demo";
import { isSameOrigin } from "@/lib/same-origin";

// Plain form POST + 303 redirect: a full page load guarantees fresh numbers afterwards.
export async function POST(req: Request) {
  const back = new URL("/dashboard", req.url);
  if (!isSameOrigin(req)) return new NextResponse("Forbidden", { status: 403 });
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/login", req.url), 303);
  const op = (await req.formData()).get("op");
  if (op === "load") {
    if (rateLimit(`demo:${user.id}`, 5, 60 * 60 * 1000).ok) await loadDemoData(user.id);
  } else if (op === "remove") {
    await removeDemoData(user.id);
  }
  return NextResponse.redirect(back, 303);
}
