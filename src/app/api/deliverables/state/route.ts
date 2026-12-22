import { createHash } from "node:crypto";
import { after, NextRequest, NextResponse } from "next/server";
import type { DeliverableRow } from "@/app/api/deliverables/route";
import { can, DELIVERABLE_READERS, getApiUser } from "@/lib/api-user";
import { getEnvelopes, putEnvelope, withLock } from "@/lib/data-store";
import { applyRowEdit, unwrapOverrides, unwrapRows } from "@/lib/deliverable-merge";
import { getSheetRows, SheetPrivateError } from "@/lib/sheet-source";
import { runCompletionEffects } from "@/lib/completion-effects";

/**
 * Everything the deliverable screens need in one request. Send ?v=<version>
 * from the last answer to get a tiny "unchanged" reply when nothing moved.
 */
export async function GET(req: NextRequest) {
  const user = await getApiUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, DELIVERABLE_READERS, "view")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const query = req.nextUrl.searchParams;
  try {
    const [rows, [ov, local, hidden]] = await Promise.all([
      getSheetRows(query.has("fresh")),
      getEnvelopes(["deliverable-overrides", "deliverable-local-rows", "deliverable-hidden"]),
    ]);
    const state = {
      rows,
      overrides: unwrapOverrides(ov?.data),
      localRows: unwrapRows(local?.data),
      hidden: Array.isArray(hidden?.data) ? (hidden.data as string[]) : [],
    };
    const version = createHash("sha1").update(JSON.stringify(state)).digest("base64url");
    if (version === query.get("v")) return NextResponse.json({ unchanged: true, version });
    return NextResponse.json({ ...state, version });
  } catch (err) {
    if (err instanceof SheetPrivateError) return NextResponse.json({ error: "sheet_private" }, { status: 502 });
    console.error("[deliverables/state] GET failed:", err);
    return NextResponse.json({ error: "Could not load deliverables" }, { status: 502 });
  }
}

type Action =
  | { action: "save"; base: DeliverableRow; row: DeliverableRow }
  | { action: "hide"; id: string; hidden: boolean }
  | { action: "create"; row: DeliverableRow }
  | { action: "delete"; id: string };

export async function POST(req: NextRequest) {
  const user = await getApiUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!can(user, ["deliverables"], "edit")) return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = (await req.json().catch(() => null)) as Action | null;
  const isRow = (r: DeliverableRow | undefined) => typeof r?.id === "string" && !!r.id && Array.isArray(r.deliverables);

  try {
    if (body?.action === "save" && isRow(body.row) && isRow(body.base) && body.row.id === body.base.id) {
      const { row, base } = body;
      const saved = await withLock("deliverable-overrides", async () => {
        const [envelope] = await getEnvelopes(["deliverable-overrides"]);
        const overrides = unwrapOverrides(envelope?.data);
        const current = overrides[row.id];
        const next = applyRowEdit(current ?? base, base, row);
        await putEnvelope("deliverable-overrides", { ...overrides, [row.id]: next });
        after(() => runCompletionEffects({ [row.id]: current ?? base }, { [row.id]: next }));
        return next;
      });
      return NextResponse.json({ override: saved });
    }

    if (body?.action === "hide" && typeof body.id === "string") {
      const hidden = await withLock("deliverable-hidden", async () => {
        const [envelope] = await getEnvelopes(["deliverable-hidden"]);
        const ids = new Set(Array.isArray(envelope?.data) ? (envelope.data as string[]) : []);
        if (body.hidden) ids.add(body.id); else ids.delete(body.id);
        await putEnvelope("deliverable-hidden", Array.from(ids));
        return Array.from(ids);
      });
      return NextResponse.json({ hidden });
    }

    if ((body?.action === "create" && isRow(body.row)) || (body?.action === "delete" && typeof body.id === "string")) {
      const localRows = await withLock("deliverable-local-rows", async () => {
        const [envelope] = await getEnvelopes(["deliverable-local-rows"]);
        const rows = unwrapRows(envelope?.data);
        const id = body.action === "create" ? body.row.id : body.id;
        const others = rows.filter((r) => r.id !== id);
        const next = body.action === "create" ? [body.row, ...others] : others;
        await putEnvelope("deliverable-local-rows", next);
        return next;
      });
      return NextResponse.json({ localRows });
    }

    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  } catch (err) {
    console.error("[deliverables/state] POST failed:", err);
    return NextResponse.json({ error: "Storage error" }, { status: 500 });
  }
}
