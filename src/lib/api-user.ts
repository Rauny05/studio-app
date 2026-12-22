import type { NextRequest } from "next/server";
import { getServerSession } from "next-auth";
import { ADMIN_EMAIL, authOptions } from "@/app/api/auth/[...nextauth]/route";
import { verifyMobileToken } from "@/lib/mobile-auth";
import { loadUsers } from "@/lib/users-store";

export interface ApiUser {
  email: string;
  admin: boolean;
  permissions: string[];
}

/** The signed-in user from a web session or a phone-app token, with current permissions. */
export async function getApiUser(req: NextRequest): Promise<ApiUser | null> {
  const session = await getServerSession(authOptions);
  if (session?.user?.email) {
    return {
      email: session.user.email,
      admin: session.user.role === "admin",
      permissions: session.user.permissions ?? [],
    };
  }

  const mobile = await verifyMobileToken(req);
  if (!mobile) return null;
  if (mobile.email === ADMIN_EMAIL) return { email: mobile.email, admin: true, permissions: [] };
  // Phone tokens last 90 days, so look the user up rather than trusting the token's role.
  const found = (await loadUsers()).find((u) => u.email === mobile.email);
  if (!found) return null;
  return { email: found.email, admin: found.role === "admin", permissions: found.permissions ?? [] };
}

/** True if the user holds any of these section permissions at the given level. */
export function can(user: ApiUser, sections: readonly string[], level: "view" | "edit"): boolean {
  if (user.admin) return true;
  return sections.some(
    (s) => user.permissions.includes(s) || (level === "view" && user.permissions.includes(`${s}:view`)),
  );
}

/** Dashboard and Calendar show deliverables too, so those permissions include reading them. */
export const DELIVERABLE_READERS = ["deliverables", "dashboard", "calendar"] as const;

const DELIVERABLE_RULE = { read: DELIVERABLE_READERS, write: ["deliverables"] };

export const SYNC_RULES: Record<string, { read: readonly string[]; write: readonly string[] }> = {
  kanban: { read: ["projects", "dashboard", "calendar"], write: ["projects", "dashboard", "calendar"] },
  todos: { read: ["todos"], write: ["todos"] },
  reels: { read: ["dashboard", "calendar"], write: ["dashboard", "calendar"] },
  "priority-videos": { read: ["dashboard"], write: ["dashboard"] },
  cash: { read: ["cash"], write: ["cash"] },
  "deliverable-overrides": DELIVERABLE_RULE,
  "deliverable-local-rows": DELIVERABLE_RULE,
  "deliverable-hidden": DELIVERABLE_RULE,
};
