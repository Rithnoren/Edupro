---
name: edupro-dev
description: How to work in the Schoolama/edupro repository - setup, code patterns, authorization pitfalls, validation commands, integration tests, safety rules and the delivery plan. Use when adding or changing features, pages, resources, server actions, API routes, database schema or tests, when running or debugging the app, or when asked about project status or next steps.
---

# edupro development skill

The product is **one school with one campus**; `MULTI_TENANT_ENABLED` stays unset. Multi-school and multi-campus work is parked. Use the `edupro-multitenant` skill only if a task touches that parked code.

## Start here
1. Read `app/docs/plan` (phases and release gates). Verify its status claims against the code and `git status`; it can lag behind.
2. Read the relevant part of `app/README.md` and, for schema work, `app/docs/database-design.md`.
3. Check the worktree. Keep uncommitted changes you did not make.

Stack: Next.js 15 App Router, React 19, TypeScript, Tailwind 4, Prisma 6, PostgreSQL 16, Node 22. All app commands run in `app/`.

## Where things live
| Need | Location (under `app/src`) |
| --- | --- |
| Session, request context, row scoping, audit | `lib/auth/context.ts` |
| Page and resource permissions | `lib/auth/permissions.ts`, `middleware.ts` |
| List/form/CRUD framework | `shared/` |
| One entity's UI, writes and access rules | `app/(app)/<name>/definition.tsx`, `access.ts` |
| Academic backend and API | `lib/academic/`, `app/api/academic/route.ts` |
| Tenancy and settings | `lib/tenancy/`, `lib/settings/` |

Schema, migrations and seeds are in `app/prisma/`.

## Code patterns
- Add a list entity: `definition.tsx` and `access.ts`, three route files (copy `subjects`), register in `shared/registry.ts` and `shared/access.ts`, add the menu entry in `app/(app)/layout.tsx`.
- Read rows with `scoped(ctx, resource, where)`, never an unscoped `findUnique` on a client-supplied id.
- Saves and deletes go through `shared/actions.ts`, which checks `canWrite`, validates references and writes the audit log. Custom server actions must do the same checks themselves.
- A new reference type needs `RefKey` and `REF_MODEL` entries. `refCheck` assumes unlisted types have a `campusId`.
- Users only see error text for messages equal to `Not allowed` or starting with `You cannot`; other thrown errors become a generic message.
- Academic writes are zod commands (`lib/academic/contracts.ts`) executed in `commands.ts`; authorize inside the command.

## Authorization pitfalls
- `canOpenPath` returns **true** for any path that is neither a registered resource nor listed in `PAGE_ACCESS`. Add every new admin page to `PAGE_ACCESS`, and check the role in its server actions and queries too.
- API routes are not protected by path rules. Each query and command must check role and scope.
- Middleware answers signed-out `/api/` calls with 401. `getCtx` still redirects, so new API routes should check the session themselves.
- `getCtx` trusts the `x-pathname` header set by middleware; do not bypass or narrow the middleware matcher without reviewing this.
- `MULTI_TENANT_ENABLED` changes how `getCtx` picks role and campus. Check both states.
- Attendance and results for students and parents are scoped by school plus role filter, not the active campus.

## Database
- Migrations contain triggers and constraints that `schema.prisma` cannot express. Review the SQL; never use `prisma db push`.
- Create with `npx prisma migrate dev --create-only` against an isolated database, edit the SQL, then test with `npx prisma migrate deploy`.
- Never apply migrations to a shared database without explicit approval, a verified backup and a rehearsal on a copy.

## Validate
```powershell
npm run typecheck
npm run lint
npm run test:unit
npm run format -- <files you changed>
```
Do not format the whole project. The pre-commit hook runs lint-staged and needs installed dependencies.

Integration suites each need their own database, named `edupro_<name>_test_<12 hex>`:

| `<name>` | Script in `app/scripts` | Server port | Multi-tenant | Seed |
| --- | --- | --- | --- | --- |
| campus | `campus-integration.test.mjs` | 31765 | false | yes |
| academic | `academic-api.test.mjs` | 31767 | false | no |
| snapshot | `grade-snapshot-integration.test.mjs` | none | false | yes |
| offering | `campus-offerings.test.mjs` | 31771 | false | no |
| tenancy | `tenancy-integration.test.mjs` | 31769 | true | yes |
| setup | `setup-api.test.mjs` | 31773 | false | no |

For each: create the database, set `DATABASE_URL` to it in the shell, run `npx prisma migrate deploy` (and `npx prisma db seed` if marked), start the app with the same environment on that port, then `npx tsx --test scripts/<script>`. Do not overwrite the developer's `app/.env`; some scripts read `AUTH_SECRET` from it, so the server must use the same value. `npm run test:e2e` needs a seeded isolated database and a multi-tenant server on port 31770. `.github/workflows/ci.yml` is the reference setup.

## Local setup and safety
- Database: `docker compose up -d` (port 5442). Follow the README quick start on a fresh local database only.
- On Windows, stop this project's dev server before `npm ci` or `prisma generate`; a loaded Prisma engine locks files and can leave `node_modules` half removed.
- The machine may be shared. Ask before stopping processes you did not start, deleting files, or running `db:reset` / `migrate reset`.
- Treat application data as dummy data. Never commit `.env` files or secrets.

## Delivery rules
- Work in the phase order of `app/docs/plan` and meet its "Done means" list.
- Backend and API first; the owner designs the new front end later, inside this app. Do not create new screens or redesign; fix defects in existing ones.
- Build teaching features on the academic backend (sections, section enrollment, tasks, section attendance). Legacy lessons, attendance and results are for testing only.
- Put setup rules in `src/lib/setup/` and share them between screens and `/api/v1/setup` routes. Guard those routes with `requireSchoolAdmin`.
- Keep changes small and per concern: one migration each, with tests for allowed and denied access.
- Report what was and was not run. Do not call work tested if integration or browser suites were skipped.
- Update the plan and docs when a decision or behaviour changes. Ask before changing an assumption listed in the plan.
