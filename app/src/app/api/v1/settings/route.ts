import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCtx } from "@/lib/auth/context";
import { clearCampusOverride, getResolvedSettings, SettingsError, setCampusOverride } from "@/lib/settings/service";
import { invalidMutation, readJson, respond } from "@/lib/tenancy/http";

const command = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("set-override"),
    campusId: z.string().min(1).max(100),
    key: z.string().min(1).max(100),
    value: z.unknown(),
  }),
  z.object({
    action: z.literal("clear-override"),
    campusId: z.string().min(1).max(100),
    key: z.string().min(1).max(100),
  }),
]);

function failure(error: unknown): NextResponse {
  if (error instanceof SettingsError) return respond({ error: error.message }, error.status);
  console.error("Settings API error:", error);
  return respond({ error: "Unable to complete the settings request." }, 500);
}

export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const campusId = req.nextUrl.searchParams.get("campusId") ?? ctx.activeCampusId;
  if (!campusId) return respond({ error: "Campus not found." }, 404);
  try {
    return respond({ data: { campusId, settings: await getResolvedSettings(ctx, campusId) } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  const invalid = invalidMutation(req);
  if (invalid) return invalid;
  const ctx = await getCtx();
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const parsed = command.safeParse(body.value);
  if (!parsed.success) return respond({ error: "Invalid settings command.", details: parsed.error.issues }, 400);
  try {
    const data =
      parsed.data.action === "set-override"
        ? await setCampusOverride(ctx, parsed.data.campusId, parsed.data.key, parsed.data.value)
        : await clearCampusOverride(ctx, parsed.data.campusId, parsed.data.key);
    return respond({ data });
  } catch (error) {
    return failure(error);
  }
}
