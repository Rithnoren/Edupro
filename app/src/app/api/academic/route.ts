import { NextResponse, type NextRequest } from "next/server";
import { Prisma } from "@prisma/client";
import { getCtx } from "@/lib/auth/context";
import { academicCommand } from "@/lib/academic/contracts";
import { AcademicError, executeAcademicCommand } from "@/lib/academic/commands";
import { getCatalog, getSection, getStudentAttendance, getStudentGuardians, getStudentSections, getStudentSubmissions, getStudentYears, listSections } from "@/lib/academic/queries";
import { isAcademicSetupConflict } from "@/lib/academic/setup-lock";

function failure(error: unknown) {
  if (error instanceof AcademicError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (isAcademicSetupConflict(error) ||
      (error instanceof Prisma.PrismaClientKnownRequestError && ["P2002", "P2003", "P2004"].includes(error.code))) {
    return NextResponse.json({ error: "The record conflicts with existing data. Refresh and try again." }, { status: 409 });
  }
  console.error("Academic API error:", error);
  return NextResponse.json({ error: "Unable to complete the academic request." }, { status: 500 });
}

export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  const sectionId = req.nextUrl.searchParams.get("sectionId");
  const studentId = req.nextUrl.searchParams.get("studentId");
  const view = req.nextUrl.searchParams.get("view");
  if (sectionId && studentId) return NextResponse.json({ error: "Choose a section or a student." }, { status: 400 });
  if (view && !(view === "catalog" && !studentId && !sectionId) &&
      !(["submissions", "attendance", "sections", "guardians"].includes(view) && studentId && !sectionId)) {
    return NextResponse.json({ error: "Invalid view." }, { status: 400 });
  }
  try {
    const data = view === "catalog" ? await getCatalog(ctx) : sectionId ? await getSection(ctx, sectionId) : studentId
      ? view === "guardians" ? await getStudentGuardians(ctx, studentId)
        : view === "submissions" ? await getStudentSubmissions(ctx, studentId)
        : view === "attendance" ? await getStudentAttendance(ctx, studentId)
          : view === "sections" ? await getStudentSections(ctx, studentId) : await getStudentYears(ctx, studentId)
      : await listSections(ctx);
    return NextResponse.json({ data }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if ((origin && (!host || origin !== `${req.nextUrl.protocol}//${host}`)) ||
      req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return NextResponse.json({ error: "Invalid request origin or content type." }, { status: 403 });
  }
  const ctx = await getCtx();
  const body = await req.text();
  if (body.length > 65_536) return NextResponse.json({ error: "Request is too large." }, { status: 413 });
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = academicCommand.safeParse(value);
  if (!parsed.success) return NextResponse.json({ error: "Invalid academic command.", details: parsed.error.issues }, { status: 400 });
  try {
    const data = await executeAcademicCommand(ctx, parsed.data);
    const created = parsed.data.action.startsWith("create-") ||
      parsed.data.action === "enroll-student" || parsed.data.action === "assign-teacher";
    return NextResponse.json({ data }, { status: created ? 201 : 200, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return failure(error);
  }
}
