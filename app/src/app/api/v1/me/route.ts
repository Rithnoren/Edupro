import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { CONTEXT_COOKIE } from "@/lib/tenancy/context-cookie";
import { requireSession, respond } from "@/lib/tenancy/http";
import { activeContext } from "@/lib/tenancy/select";

export async function GET(req: NextRequest) {
  const auth = await requireSession(req);
  if (auth.error) return auth.error;
  const { uid } = auth.session;
  const user = await prisma.user.findFirst({
    where: { id: uid, active: true },
    select: { id: true, name: true, email: true },
  });
  if (!user) return respond({ error: "Sign in required." }, 401);
  const { contexts, active } = await activeContext(uid, req.cookies.get(CONTEXT_COOKIE)?.value);
  return respond({ data: { user, activeContext: active, contexts } });
}
