import { Sidebar } from "@/components/sidebar";
import { requireUser } from "@/lib/auth/session";
import { isAdminEmail } from "@/lib/env";
import { redirect } from "next/navigation";
import { isLaunched } from "@/lib/launch";
import { logout } from "../(auth)/actions";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  if (!isAdminEmail(user.email) && !(await isLaunched())) redirect("/");
  return (
    <div className="md:flex">
      <Sidebar userName={user.name || user.email} logout={logout} isAdmin={isAdminEmail(user.email)} />
      <main className="min-w-0 flex-1 px-4 pb-12 pt-6 md:px-7">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-6">{children}</div>
      </main>
    </div>
  );
}
