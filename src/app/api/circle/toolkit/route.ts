import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { hasEntitlement } from "@/lib/billing/access";

// The toolkit is an Inner Circle perk, so it's served only to members (never from /public).
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  if (!(await hasEntitlement(user, "circle"))) return new NextResponse("Inner Circle only", { status: 403 });
  const file = await readFile(path.join(process.cwd(), "private/templates/Echelon-Inner-Circle-Toolkit.xlsx"));
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="Echelon-Inner-Circle-Toolkit.xlsx"',
      "Cache-Control": "private, no-store",
    },
  });
}
