import { redirect } from "next/navigation";
import { canSeeFullSite } from "@/lib/launch";

// Sign-ups open when Echelon is released.
export default async function SignupGate({ children }: { children: React.ReactNode }) {
  if (!(await canSeeFullSite())) redirect("/");
  return children;
}
