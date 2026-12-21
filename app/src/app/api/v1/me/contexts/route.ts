import type { NextRequest } from "next/server";
import { z } from "zod";
import { CONTEXT_COOKIE } from "@/lib/tenancy/context-cookie";
import { invalidMutation, readJson, requireSession, respond } from "@/lib/tenancy/http";
import { activeContext, authorizeContext, contextCookie, recordContextSwitch } from "@/lib/tenancy/select";

const select = z.object({ campusId: z.string().min(1).max(100) });

export async function GET(req: NextRequest) {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const { contexts, active } = await activeContext(auth.session.uid, req.cookies.get(CONTEXT_COOKIE)?.value);
  return respond({ data: { contexts, activeContext: active } });
}

export async function POST(req: NextRequest) {
  const invalid = invalidMutation(req);
  if (invalid) return invalid;
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const body = await readJson(req);
  if ("error" in body) return body.error;
  const parsed = select.safeParse(body.value);
  if (!parsed.success) return respond({ error: "Invalid request.", details: parsed.error.issues }, 400);
  const context = await authorizeContext(auth.session.uid, parsed.data.campusId);
  if (!context) return respond({ error: "You cannot access that campus." }, 403);
  await recordContextSwitch(auth.session.uid, context);
  const res = respond({ data: { activeContext: context } });
  const cookie = await contextCookie(auth.session.uid, context);
  res.cookies.set(cookie.name, cookie.value, cookie.options);
  return res;
}
