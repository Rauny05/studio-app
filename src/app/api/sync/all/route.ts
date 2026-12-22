import { NextRequest, NextResponse } from "next/server";
import { can, getApiUser, SYNC_RULES } from "@/lib/api-user";
import { getEnvelopes } from "@/lib/data-store";

/**
 * All requested stores in one request: ?todos=<updatedAt>&reels=<updatedAt>.
 * A store whose updatedAt already matches comes back without its data. A store
 * the user may not read is left out.
 */
export async function GET(req: NextRequest) {
  const user = await getApiUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const known = req.nextUrl.searchParams;
  const keys = Array.from(known.keys()).filter(
    (k) => Object.hasOwn(SYNC_RULES, k) && can(user, SYNC_RULES[k].read, "view"),
  );
  try {
    const envelopes = await getEnvelopes(keys);
    const stores = Object.fromEntries(
      keys.map((key, i) => {
        const env = envelopes[i];
        if (!env) return [key, { data: null, updatedAt: null }];
        return [key, env.updatedAt === known.get(key) ? { updatedAt: env.updatedAt, unchanged: true } : env];
      }),
    );
    return NextResponse.json({ stores });
  } catch (err) {
    console.error("[sync/all] GET failed:", err);
    return NextResponse.json({ error: "Storage error" }, { status: 500 });
  }
}
