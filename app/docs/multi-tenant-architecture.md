# Multi-tenant architecture (decision record)

Status: accepted, phases 1-2 implemented behind `MULTI_TENANT_ENABLED` (default off).
See [database-design.md](database-design.md) for the full schema.

## Goal

Run a school group (Organization) with several Schools, each with several
Campuses, on one database. The existing single-campus app keeps working unchanged
when the flag is off. The only new UI is a context selector.

```
Organization (tenant boundary: billing, isolation, audit)
 └─ School (branding, curricula, grading, calendar, entitlements)
     └─ Campus (students, staff, classes, local operational settings)
```

A single-school customer has one Organization and one School; the Organization
level is never shown to them.

## Decisions

| #   | Decision                                                                                                                                                                            | Reason                                                                                                               |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| 1   | Shared database and schema; `Organization` is the tenant boundary.                                                                                                                  | Cheapest to operate; a large tenant can be moved to its own database later.                                          |
| 2   | `School.organizationId` is nullable in Prisma, but a `BEFORE INSERT` trigger creates an Organization when none is given, and the migration backfills existing schools.              | Legacy code and tests create schools without an organization. The column is always populated.                        |
| 3   | Access is a set of `RoleAssignment` rows scoped to an organization, school or campus. The `Role` enum is unchanged.                                                                 | The old role names and permission tables keep working. An organization admin is `SUPER_ADMIN` at ORGANIZATION scope. |
| 4   | Users who have never had an assignment fall back to `User.role`, `User.campusId` and `UserCampus`. Once managed, deleting or deactivating assignments never restores legacy access. | Users created by the old UI keep working without undoing revocations.                                                |
| 5   | Parents also receive CAMPUS contexts for the campuses of their linked children (same school).                                                                                       | A parent with children on several campuses signs in once.                                                            |
| 6   | The active context (campus) is stored in a signed `edupro_context` cookie and is revalidated against the database on every request.                                                 | A client-supplied campus or school id is never proof of access.                                                      |
| 7   | Branding (logo, colours, theme, school name display) is owned by the School. Campuses cannot override it.                                                                           | Agreed requirement. Enforced in the server-side settings service.                                                    |
| 8   | Settings resolve campus override, then school default, then system default. Overrides are sparse and stored in `Campus.settings.overrides`.                                         | No schema change; legacy contact-detail writes already preserve unknown keys.                                        |
| 9   | One programme per student enrollment (unchanged). Grade ranges stay configurable per programme.                                                                                     | Agreed requirement.                                                                                                  |
| 10  | `AuditLog.organizationId` is filled by a trigger from `schoolId`.                                                                                                                   | Every audit writer is covered without code changes.                                                                  |

### Defaults taken for open questions (change here if the owner disagrees)

1. "All campuses" view for organization admins: **not provided yet**. Every page
   assumes one active campus.
2. Identity: `User.email` stays globally unique. Teacher, Student and Parent
   profiles stay campus-keyed. A tenant-level person record is a later phase.
3. Privacy and deletion: records are archived, not deleted. Erasure requests need
   a separate procedure before real student data is stored.
4. Transfers between schools: not enabled. Transfers between campuses of the same
   school keep the existing rules.
5. Settings campuses can never override: branding, entitlements (`modules.*`),
   grading scales and report-card templates.

## Permission matrix

Scope grants access to the campuses below it. The legacy role decides what the
user can do inside the selected campus (see `src/lib/auth/permissions.ts`).

| Assignment                                             | Access                                                          |
| ------------------------------------------------------ | --------------------------------------------------------------- |
| SUPER_ADMIN @ ORGANIZATION                             | Every active campus of every school in the organization         |
| SUPER_ADMIN @ SCHOOL                                   | Every active campus of the school (the existing "global admin") |
| CAMPUS_ADMIN, STAFF, TEACHER, STUDENT, PARENT @ CAMPUS | That campus                                                     |
| PARENT (derived)                                       | Campuses of the linked children                                 |

If several assignments cover a campus, the highest role wins:
SUPER_ADMIN, CAMPUS_ADMIN, STAFF, TEACHER, PARENT, STUDENT.

Settings changes: SUPER_ADMIN may change overridable settings of any campus in
their school; CAMPUS_ADMIN only for their own campus. Branding is read-only for
everyone through the settings service.

## Settings registry

| Key                                                                                                        | Storage                                     | Campus override |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------- | --------------- |
| `branding.primaryColor`, `branding.accentColor`                                                            | `School.primaryColor`, `School.accentColor` | No              |
| `branding.theme`                                                                                           | `School.settings.theme`                     | No              |
| `branding.schoolLogo`, `branding.navigationLogo`, `branding.logoFormat`, `branding.showSchoolName`         | `School.settings.schoolProfile.*`           | No              |
| `entitlements.finance`, `entitlements.attendance`, `entitlements.messages`                                 | `School.modules.*`                          | No              |
| `locale.timezone`, `locale.currency`                                                                       | `School.timezone`, `School.currency`        | Yes             |
| `calendar.workingDays`, `calendar.dayStart`, `calendar.dayEnd`, `calendar.periodMinutes`, `calendar.terms` | `School.settings.*`                         | Yes             |

Overrides live in `Campus.settings.overrides.<key>`. Resetting removes the key so
the campus inherits later school changes.

## Compatibility contract (flag off)

- Pages, routes, layout, role names and form behaviour are unchanged.
- `getCtx`, `scoped`, `campusWhere`, `roleWhere` and `audit` keep their
  signatures. The context is still the school's first active campus.
- Existing migrations and seed data keep working.
- The baseline suites must pass unchanged: typecheck, `eslint src scripts prisma`,
  unit tests, `campus-integration`, `academic-api`, `grade-snapshot-integration`.

## Flag on

- After sign-in, `getCtx` computes the user's contexts. One available context is
  selected automatically. Several contexts redirect to `/select-context`.
- `ctx.schoolId`, `ctx.activeCampusId`, `ctx.allowedCampusIds` and `ctx.role`
  come from the selected context, so existing queries scope correctly.
- Middleware uses the role in the signed context cookie (or the session role when
  there is none) for a coarse page check, and forwards the real path in an
  `x-pathname` header it always overwrites. `getCtx` then re-checks that path
  against the role from the database, so a stale or forged cookie role cannot open
  a page. Do not redirect from a server component to a route handler to fix
  cookies: Next's client router renders a blank page. Cookies are set only by
  the sign-in action (single campus), the selector action and the select API.
- The account menu gets a "Switch campus" link only when the user has more than
  one context.

### Access and sign-in policy

- The managed-assignment migration marks users with existing active or inactive
  assignments. A database trigger marks users when assignments are created or
  reassigned and prevents clearing that marker. Users whose assignments were
  deleted before the migration cannot be identified automatically; review their
  access before migration. Flag-off behavior remains legacy and does not enforce
  assignment revocation.
- An active guardian independently receives parent contexts for linked,
  non-archived children in the same school. Deactivating the account blocks all
  contexts; revoking assignments alone does not remove guardian access.
- With multi-tenancy enabled, `/login` is generic even for direct school links
  and a single organization. With the flag off, the original school selector
  and branding remain public.

## API (versioned, UI-independent)

- `GET /api/v1/me`: user, active context and contexts.
- `GET /api/v1/me/contexts`, `POST /api/v1/me/contexts` `{ campusId }`: list and select.
- `GET /api/v1/settings?campusId=`: resolved settings with source and override flag.
- `POST /api/v1/settings` `{ action: "set-override" | "clear-override", campusId, key, value? }`.

Responses use `{ data }` or `{ error }`. Mutations require a matching `Origin`
and `Content-Type: application/json`, like `/api/academic`.

## Migration

`20261221090000_multi_tenant_foundation`, expand then backfill:

1. Create `Organization`, `RoleAssignment`, enum `ScopeType`.
2. Add `School.organizationId`, `AuditLog.organizationId`.
3. Backfill one Organization per existing School.
4. Backfill role assignments from users and `UserCampus`.
5. Add integrity triggers (organization default, assignment scope consistency,
   audit organization).

Nothing is dropped or renamed. Contract steps (making `organizationId`
non-nullable in Prisma, removing the legacy fallback) wait until the new UI
replaces the old screens.

## Test plan

- Unit: context building and role precedence, context cookie, settings registry,
  resolution and branding lock.
- Integration (`scripts/tenancy.test.mjs`, flag on, dedicated database):
  backfill, triggers, selector, cross-organization denial, organization admin
  across schools, settings API.
- Regression: the baseline suites above, flag off.

## Campus programme offerings

The target is one offering per campus, programme and academic year. A new year
inherits the school programme and grade range unless the campus overrides them.
Completed-year settings must remain fixed and cannot be changed. Existing
years have no recorded offering history, so their original settings cannot be
reconstructed reliably.

`CampusProgramme` stores campus overrides and captured school defaults for each
year. Triggers refresh school defaults in open years, preserve completed years,
and keep offerings locked if a completed year is extended. Past defaults
backfilled from current values are marked as estimates. The academic API checks
the selected year's offering for enrollments and teaching sections. Legacy
classes, subjects and programme-grade mappings remain year-independent.
Offerings can be managed through the academic API; a management screen and
campus-specific academic calendars are not yet available.

## Later phases (not implemented)

Moving legacy `Class`/`Lesson`/`Result` screens onto the academic backend,
tenant-level person identity, pagination and index review, idempotency keys,
row-level security as a second layer, and a load test on realistic data.
