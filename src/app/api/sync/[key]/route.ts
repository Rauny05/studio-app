import { after, NextRequest, NextResponse } from "next/server";
import { can, getApiUser, SYNC_RULES } from "@/lib/api-user";
import { getEnvelopes, putEnvelope, withLock } from "@/lib/data-store";
import { unwrapOverrides, unwrapRows } from "@/lib/deliverable-merge";
import { runCompletionEffects } from "@/lib/completion-effects";

type Params = { params: Promise<{ key: string }> };

async function authorize(req: NextRequest, { params }: Params, level: "view" | "edit") {
  const user = await getApiUser(req);
  if (!user) return { error: NextResponse.json({ error: "Unauthorized" }, { status: 401 }) };
  const { key } = await params;
  const rule = Object.hasOwn(SYNC_RULES, key) ? SYNC_RULES[key] : null;
  if (!rule) return { error: NextResponse.json({ error: "Invalid key" }, { status: 400 }) };
  if (!can(user, level === "view" ? rule.read : rule.write, level)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  return { key };
}

export async function GET(req: NextRequest, ctx: Params) {
  const { key, error } = await authorize(req, ctx, "view");
  if (error) return error;
  try {
    const [envelope] = await getEnvelopes([key]);
    return NextResponse.json(envelope ?? { data: null, updatedAt: null });
  } catch (err) {
    console.error(`[sync/${key}] GET failed:`, err);
    return NextResponse.json({ error: "Storage error" }, { status: 500 });
  }
}

export async function POST(req: NextRequest, ctx: Params) {
  const { key, error } = await authorize(req, ctx, "edit");
  if (error) return error;
  try {
    const body = await req.json();

    // The web app saves one card at a time through /api/deliverables/state.
    // This whole-map write remains for the phone apps and tabs opened before
    // that change. It adds to the saved cards and never drops one.
    if (key === "deliverable-overrides") {
      const updatedAt = await withLock(key, async () => {
        const [envelope] = await getEnvelopes([key]);
        const previous = unwrapOverrides(envelope?.data);
        const next = { ...previous, ...unwrapOverrides(body) };
        const at = await putEnvelope(key, next);
        after(() => runCompletionEffects(previous, next));
        return at;
      });
      return NextResponse.json({ ok: true, updatedAt });
    }

    const data = key === "deliverable-local-rows" ? unwrapRows(body) : body;
    // Web clients say which version they edited. If the saved one is newer they
    // get it back to merge. The phone apps don't send this and simply write.
    const base = req.headers.get("x-base-version");
    return await withLock(key, async () => {
      if (base !== null) {
        const [current] = await getEnvelopes([key]);
        if (current && current.updatedAt !== base) return NextResponse.json(current, { status: 409 });
      }
      return NextResponse.json({ ok: true, updatedAt: await putEnvelope(key, data) });
    });
  } catch (err) {
    console.error(`[sync/${key}] POST failed:`, err);
    return NextResponse.json({ error: "Storage error" }, { status: 500 });
  }
}
