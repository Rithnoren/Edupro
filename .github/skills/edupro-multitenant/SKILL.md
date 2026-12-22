---
name: edupro-multitenant
description: PARKED. Reference for the multi-organization, multi-school and multi-campus code in Schoolama/edupro. The product is now one school with one campus, so use this only when a task touches MULTI_TENANT_ENABLED, src/lib/tenancy, scoped role assignments, context selection or settings inheritance, or when the owner resumes multi-campus work.
---

# edupro multi-tenant K-12 skill

**Parked on 2026-12-22.** `app/docs/plan` is the current plan and takes priority over the target model, scope and delivery phases below. Do not extend or delete the multi-tenant code; keep its tests passing.

## Stack and layout
- Next.js 15 (App Router), TypeScript, Tailwind 4, Prisma 6, PostgreSQL. App lives in `app/`.
- Schema: `app/prisma/schema.prisma`; migrations in `app/prisma/migrations`; seed in `app/prisma/seeds`.
- Auth/context: `app/src/lib/auth/context.ts` (`getCtx`, `scoped`, `campusWhere`, `audit`), `session.ts`, `app/src/middleware.ts`.
- Academic backend: `app/src/lib/academic/*` and `POST/GET /api/academic`.
- Docs to keep current: `app/README.md`, `app/docs/database-design.md`.
- Tests are `node:test` scripts in `app/scripts/*.test.mjs`.

## Current state (verify before relying on it)
- Hierarchy is `Organization -> School -> Campus` (migration `20261221090000_multi_tenant_foundation`). `School.organizationId` is nullable in Prisma but a trigger always fills it.
- `RoleAssignment` (ORGANIZATION/SCHOOL/CAMPUS scope, legacy `Role` enum) grants access. Only users never managed by assignments fall back to `User.role`/`campusId`/`UserCampus`; a database-maintained `User.managedRoleAssignments` marker survives revocation and deletion. Guardians independently reach their linked children's campuses in the same school.
- `MULTI_TENANT_ENABLED` unset: `getCtx()` resolves the school's first active campus (unchanged). `true`: it resolves campus, school and role from the signed `edupro_context` cookie, revalidated against the database; several contexts redirect to `/select-context`; middleware forwards `x-pathname` and `getCtx` re-checks page access with the database role. Never redirect from a server component to a route handler (blank page in Next's client router); set cookies only in server actions and route handlers that are the direct target of a request.
- Code: `src/lib/tenancy/*` (contexts, loader, cookie, select, http), `src/lib/settings/*` (registry + service), `src/app/select-context`, `src/app/api/v1/{me,settings}`.
- Settings: registry-defined; campus overrides live in `Campus.settings.overrides`; branding, entitlements and grading are locked at school level. Only the API reads/writes overrides; existing settings screens do not.
- Student, Teacher, Parent, Grade, Class, Subject and most operational rows are still keyed by `campusId`; identity is not tenant-level yet.
- `StudentYearEnrollment` has a single `programmeId`.
- Early years use negative/zero grade levels (`early-years-grades.ts`); code `EYIC` is used for IEYC.
- Campus programme offerings are managed through the academic API per academic year; no offering management screen exists. School defaults are captured until year-end, and completed years are locked; pre-migration historical defaults are estimates.
- Not built yet: organization/school/campus admin screens, "all campuses" view, campus-specific academic calendars, pagination/index review, idempotency keys, row-level security, load test.
- Test commands: `npm run test:unit` for the database-free suites; others run with `npx tsx --test scripts/<file>` (plain `node --test` fails on TypeScript parameter properties). Dedicated databases are required; tenancy integration needs a flag-on dev server on port 31769.
- Style: Prettier is configured but the existing code is not Prettier-formatted. Format only files you create or change (`npm run format -- <paths>`); never mass-format. A Husky + lint-staged pre-commit hook formats and lints staged files. `npm run lint` and `npm run typecheck` must pass.
- Browser tests: `npm run test:e2e` (Playwright, `e2e/`) needs a seeded isolated DB and a flag-on server on port 31770. CI (`.github/workflows/ci.yml`) runs everything with production builds; a cold `next dev` can take 60+ seconds per page and causes timeouts and DB pool errors, so warm pages up and rerun before suspecting code.
- Browser-only bugs matter: a server component that redirects to a route handler renders a blank page in Next's client router, and `req.url` can name a different host than the browser used (cookies then vanish). Use relative `Location` headers and verify navigation flows in Playwright, not only with `fetch`.

## Target model (agreed)
- `Organization -> School (many) -> Campus (many)`. Single-school customers use one School; keep the organization level invisible to them.
- Branding (logo, colours) is owned by the **School**. Campuses can never override it; enforce on the server, not only in the UI.
- Settings resolve at read time: campus override -> school default -> system default. Store only deliberate overrides. Each setting key has a definition (type, default, validation, `overridableAtCampus`). Branding keys are not overridable.
- One student follows **one programme per enrollment**. Do not add simultaneous or combined programmes unless the owner asks.
- Programmes are configurable (IB, Cambridge, National, IEYC) with grade ranges, including early years. A campus selects which school programmes it offers per academic year. Do not hard-code grade ranges.
- Access is by scoped role assignments (organization, school, campus), not a single role plus campus.
- Student identity should stay stable across campuses; enrollment history records where and when they studied.

## Rules when implementing
1. Never trust a client-supplied school or campus id. Derive allowed scope from the authenticated user on the server and apply it in every query, export, report and file download.
2. Do not expose multi-campus or multi-school UI until scoped authorization for it exists; replacing the "first active campus" logic and the permission model are one change.
3. Prefer a central helper/Prisma extension for tenant filters over per-query `where` clauses. Consider PostgreSQL row-level security as defence in depth and test it with the real connections and background jobs.
4. Keep database integrity checks (composite FKs, triggers, `btree_gist` constraints) consistent with any new level. They do not replace application authorization.
5. Preserve history: finalized grades, snapshots and invoices keep the programme/scale captured at the time. Settings changes apply to future periods unless explicitly stated.
6. Write one migration per concern and move existing data under a default Organization. Existing migrations fail on conflicting data, so check them first.
7. Update `app/README.md` and `app/docs/database-design.md` when behaviour or schema changes.

## Scope: backend first, current UI unchanged
- Exception approved by the owner on 2026-12-22: new admin/identity UI. Its capabilities and permitted roles are still to be confirmed; see the `edupro-dev` skill.
- The owner builds the new UI/UX later. Do not change existing pages, routes, layout or visible behaviour in this scope; they must keep working exactly as today. The only new UI is one tenant/context selection screen (organization, school, campus) shown only when the user has access to more than one context. Verify the app end to end for every role after each phase.
- Keep `getCtx`/`scoped`/`campusWhere` signatures and the current role names. Change internals only, and map the old role + campus into the new scoped model in one place.
- Default context stays the single first active campus. Multi-tenant resolution is added behind a flag (suggested `MULTI_TENANT_ENABLED`, off by default).
- Use expand, backfill, contract. Do not rename or remove columns that current pages read. Do not migrate legacy `Class`/`Lesson`/`Result`/`Attendance` yet.
- Before changing code, capture a baseline (existing `scripts/*.test.mjs`, `typecheck`, `lint`) on an isolated database; re-run it after every phase and compare role-by-role page/API responses.

## Safety and workflow
- The environment may be shared. Use an isolated test database (the existing tests require names like `edupro_campus_test_<12 hex>`). Ask before any destructive reset (`db:reset`, `migrate reset`) or file deletion.
- Application data is dummy data; prefer correct architecture over preserving it.
- Validate with `npm run typecheck`, `npm run lint`, and the relevant `app/scripts/*.test.mjs` against the isolated database.

## Required tests for tenancy changes
- Cross-organization, cross-school and cross-campus read and write are denied (API, pages, exports).
- Role scope matrix: organization admin, school admin, campus admin, teacher, parent (children in several campuses), student, staff.
- Settings resolution: inherited, overridden, reset to default, locked branding key rejected for campus admins.
- Programme rules: one programme per enrollment, grade range limits including early years, campus offerings.
- Migration: existing School/Campus data moves under a default Organization without data loss.

## Phased delivery
1. Foundation: Organization model, scoped role assignments, context selection, isolation tests, audit logging.
2. Administration: school and campus creation, context switcher, settings registry/resolver, school-owned branding.
3. Academics: campus programme offerings, early years, calendar per school with campus overrides, UI moved to the new academic backend.
4. Operations and scale: pagination, indexes, background jobs, backups with tested restores, monitoring, load tests.
