# Schoolama – K12 School Management System

Configurable K12 school management (IB & Cambridge curricula). Built with Next.js 15 (App Router), TypeScript, Tailwind CSS 4, Prisma 6 and PostgreSQL. By default the app runs one school with one campus and shows only the school's first active campus; an opt-in [multi-tenant mode](#multi-tenant-mode) lets users with several campuses choose one.

See the [database design and relationship diagrams](docs/database-design.md) for the current schema and architecture limitations, and the [multi-tenant architecture decision record](docs/multi-tenant-architecture.md) for the target design.

## Quick start

```powershell
cd app
docker compose up -d          # PostgreSQL on localhost:5442
copy .env.example .env        # then set AUTH_SECRET (and keep DATABASE_URL)
npm install
npx prisma migrate dev        # create tables
npx prisma db seed            # demo data
npm run dev                   # http://localhost:3000
```

Demo accounts (password `Password123!`):

| Role         | Email                      |
| ------------ | -------------------------- |
| Global admin | `admin1@sample.school`     |
| Campus admin | `pp.admin@sample.school`   |
| Teacher      | `teacher1@sample.school` … |
| Student      | `student1@sample.school` … |
| Parent       | `parent1@sample.school` …  |
| Staff        | `staff.pp@sample.school`   |

Reset the demo data: `npm run db:reset`.

### Code style and checks

- Prettier (`.prettierrc.json`, 120 columns, with `prettier-plugin-tailwindcss`) and `.editorconfig` define the
  style. The existing code was not formatted with Prettier, so format only the files you create or change:
  `npm run format -- <paths>` and `npm run format:check -- <paths>`. Do not run it on the whole project
  without reviewing the diff.
- A Git pre-commit hook (Husky, installed by `npm install` through the `prepare` script; set `HUSKY=0` to skip)
  runs lint-staged: Prettier and ESLint on staged files, so touched files get formatted when you commit.
- `npm run lint` (ESLint with `eslint-config-prettier`) and `npm run typecheck` cover the whole project.
- `npm run test:unit` runs the suites that need no database or server. Integration suites need a dedicated
  database (see Multi-tenant mode).
- `npm run test:e2e` runs Playwright (`e2e/`). It needs a seeded isolated database and the app running with
  `MULTI_TENANT_ENABLED=true`, by default at `http://127.0.0.1:31770` (`E2E_BASE_URL` overrides). First run:
  `npx playwright install chromium`. A fresh `next dev` compiles pages on demand and can take over a minute
  per page, so open the pages once first or use a production build.
- GitHub Actions (`.github/workflows/ci.yml`) runs typecheck, lint, unit tests, the integration suites and
  the e2e suite against a Postgres service on every pull request and push to `main`. Dependabot
  (`.github/dependabot.yml`) opens weekly update pull requests and skips major Prisma and Next.js upgrades.

### Multi-tenant mode

Hierarchy: Organization, then School, then Campus. Existing schools were
migrated into one organization each. Set `MULTI_TENANT_ENABLED=true` to enable it;
with the variable unset, nothing changes for existing users.

- After sign-in, a user with one available campus goes straight to the app. A user
  with several (an administrator of a school with two campuses, an organization
  administrator, a parent with children on different campuses) first sees
  `/select-context`, and can return to it with _Switch campus_ in the account
  menu. Pages then show the chosen campus, school and role.
- Access comes from `RoleAssignment` rows (organization, school or campus scope).
  Users who have never had an assignment fall back to their legacy role and campus.
  Once managed, revoking or deleting all assignments never restores legacy
  access. Guardian links independently grant parent access to linked children's
  campuses in the same school. Disabling the account blocks all contexts. The
  selected campus is checked on every request; a client-supplied id is never
  trusted.
- The multi-tenant login page is generic, including direct school links. With
  multi-tenant mode off, the existing school selector and branding remain public.
- Versioned API: `GET /api/v1/me`, `GET`/`POST /api/v1/me/contexts`,
  `GET`/`POST /api/v1/settings`. Settings resolve campus override, then school
  default, then system default. Branding, entitlements and grading are owned by
  the school and rejected as campus overrides. See
  [multi-tenant-architecture.md](docs/multi-tenant-architecture.md).
- Not included yet: administration screens for organizations, schools and
  campuses, an "all campuses" view, a campus programme offering screen, and moving the
  existing settings screens onto the override resolver.

Apply pending migrations with `npx prisma migrate deploy` before running this
version, because the generated client reads the new columns. Do not apply a
migration to a shared database without approval and a backup.

Tests (use dedicated databases, as the scripts enforce): unit tests run with
`npx tsx --test scripts/tenancy.test.mjs`. The integration suite
`scripts/tenancy-integration.test.mjs` needs a database named
`edupro_tenancy_test_<12 hex>` and a dev server started with
`MULTI_TENANT_ENABLED=true` on port 31769 against that database. Run the other
suites with the flag unset.

### Campus programme offerings

The academic API supports `set-campus-programme` and `clear-campus-programme`
with `campusId`, `programmeId` and `academicYearId`. Set also takes `active`,
`gradeFrom` and `gradeTo`; use null for both bounds to inherit the school range.
Campus administrators can change only their permitted campuses. Catalog results
include `campusOfferings` for individual years and `offeringProgrammes` so that
disabled programmes remain identifiable. `campusProgrammes` describes the
effective current year, or the school default if no current year is selected.

School defaults propagate until the year ends; campus overrides can switch a
programme off or narrow the range. Completed-year offerings are locked at the
end of the academic year's UTC end date, including if its dates are later
extended. Conflicting year enrollments or teaching sections prevent a
restrictive change. For years already completed before migration, the school
defaults are estimates, marked `historicalEstimate`, not reconstructed history.
There is no offering management screen yet. Legacy classes, subjects and grade
mappings remain year-independent; enrollment and section commands enforce the
year-specific offering.

The integration test `scripts/campus-offerings.test.mjs` requires a dedicated
`edupro_offering_test_<12 hex>` database and a server on port 31771.

### School settings

The school has one set of settings; the settings screens have no campus overrides
or locks. Campus overrides of operational settings exist only in the versioned
settings API (see Multi-tenant mode).
_School Settings_ holds the theme, logos, languages, time zone and login message;
_School Profile_ holds the contact details of the school's campus; _Key Academic
Functions_ enables programmes and sets their grade ranges; _Curricula & Grading_
holds grade boundaries; _Grades & Levels_ maps the year groups. Instruction
language and time zone are saved preferences: they do not translate the app or
automatically convert dates. A started year locks the affected programme ranges;
changing them requires an audited correction. Changes cannot exclude linked grades.

With multi-tenant mode off, the campus is the first active campus of the school
(oldest first); other campus rows remain hidden.

### Academic calendar

Global admins manage the school-wide and programme academic years and terms;
other administrators can view them. Each scope may have one current year, and the
programme's current year takes precedence over the school-wide one. Using the
school-wide year again clears the programme's current year.
Only a global admin can start a year or correct its dates and terms after it starts.
A year needs at least one term before it can start.
Terms must fall within their year and cannot overlap.
The new subject-section backend uses years and optional task terms. Legacy
lessons, attendance and results remain separate and are not filtered by the
calendar.

### School setup API

For the future front end, in single-school mode only (404 in multi-tenant mode).
It uses the sign-in cookie and is limited to global admins. Signed-out calls get
401, other roles 403; no API call redirects to the sign-in page. Changes need the
same origin and `Content-Type: application/json`.

| Request                       | Body                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/setup/school`    |                                                                                                                                                           |
| `PATCH /api/v1/setup/school`  | Any of `name`, `timezone`, `currency`, `logoUrl`, `primaryColor`, `accentColor`, `address`, `address2`, `city`, `state`, `postalCode`, `country`, `phone` |
| `GET /api/v1/setup/calendar`  | Returns `years`, each with its `terms`                                                                                                                    |
| `POST /api/v1/setup/calendar` | One `action`, below                                                                                                                                       |

| `action`                                   | Fields                                                 |
| ------------------------------------------ | ------------------------------------------------------ |
| `create-year`                              | `name`, `startDate`, `endDate`, optional `programmeId` |
| `update-year`                              | `yearId`, `name`, `startDate`, `endDate`               |
| `set-current-year`, `clear-programme-year` | `yearId`                                               |
| `start-year`                               | `yearId`, `confirm: true`                              |
| `create-term`                              | `yearId`, `name`, `startDate`, `endDate`               |
| `update-term`                              | `termId`, `name`, `startDate`, `endDate`               |

Dates are `YYYY-MM-DD`. After a year starts, changing its dates or terms also
needs `correctionReason` (10–500 characters). The calendar screen and this API
share `src/lib/setup/calendar.ts`, so the rules are the same.

| Request                         | Body                                                                                                  |
| ------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `GET /api/v1/setup/programmes`  | Returns every catalogue and school programme with `offered`, range, `levelTerm` and labelled `levels` |
| `POST /api/v1/setup/programmes` | One `action`, below                                                                                   |

| `action`         | Fields                                                                                                                                                     |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `save-programme` | `curriculumCode`, `programmeCode`, `active`; optional `name`, `shortName`, `gradeFrom` with `gradeTo`, `levelTerm` (`GRADE` or `YEAR`), `correctionReason` |
| `set-curriculum` | `curriculumCode`, `active`                                                                                                                                 |
| `save-level`     | `level` (-2 to 13), `name`                                                                                                                                 |

Saving an active programme, here or on the screen, adds any missing level in its
range, up to 13.
Cambridge and Edexcel count in years by default, other curricula in grades. A
level the school has renamed, such as "Reception", keeps that name everywhere.
The Key Academic Functions screen and this API share
`src/lib/setup/programmes.ts`.

The integration test `scripts/setup-api.test.mjs` needs a database named
`edupro_setup_test_<12 hex>` and a server on port 31773.

| Request                       | Body                                                                                                       |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/setup/subjects`  | Returns `programmes` (offered or holding subjects) with `groups` and `subjects`, and `unassigned` subjects |
| `POST /api/v1/setup/subjects` | One `action`, below                                                                                        |

| `action`         | Fields                                                                                                                                  |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `apply-template` | `programmeId`                                                                                                                           |
| `save-group`     | `programmeId`, `name`; optional `position`, and `groupId` to change a group                                                             |
| `delete-group`   | `groupId` (empty groups only)                                                                                                           |
| `save-subject`   | `programmeId`, `name`; optional `groupId`, `kind` (`SUBJECT` or `CORE_COURSE`), `levels`, `active`, and `subjectId` to change a subject |
| `delete-subject` | `subjectId` (subjects without classes or lessons only)                                                                                  |

A template is an editable starting list for IB PYP, MYP, DP and CP, the four
Cambridge programmes and AP. It adds only what is missing and never changes what
the school has. Check it against the current programme guides. A subject name is
used once per programme. `levels` are the options a student can take, such as
`SL` and `HL`. An inactive subject cannot get new classes.

IB CP and AP are off until the school offers them, on the Key Academic Functions
screen or with `save-programme`.

| Request                      | Body                                                                      |
| ---------------------------- | ------------------------------------------------------------------------- |
| `GET /api/v1/setup/grading`  | Returns `years`, and each programme's `schemes` with `rules` and `frozen` |
| `POST /api/v1/setup/grading` | One `action`, below; all take `programmeId` and `academicYearId`          |

| `action`         | Fields                                              |
| ---------------- | --------------------------------------------------- |
| `apply-template` |                                                     |
| `save`           | `rules`, which replaces the year's rules as a whole |
| `copy`           | `fromAcademicYearId`, a year of the same programme  |

`rules` has a `method` (`DESCRIPTORS`, `CRITERIA`, `WEIGHTED`, `POINTS` or
`COMPLETION`), `decimals`, `missingWork`, `scales`, `criteria` and `categories`;
`src/lib/academic/grading-scheme.ts` defines the fields and checks. Each
programme has one set of rules per academic year. Once a mark exists in that
year, the set can no longer be created or changed. Templates are starting
values, not official boundaries; they reuse the programme's own boundaries where
it has them.

A mark in a subject class gets a grade from the year's rules only for the
`WEIGHTED` and `POINTS` methods. Criteria, descriptors and completion are judged
by the teacher, so the mark is saved without a grade. A year with no rules uses
the programme boundaries from the Curricula screen, as the older Results screen
always does. Categories, criteria, level scales and `missingWork` are stored for
the gradebook, which is not built yet.

### Academic structure backend

After applying migrations and regenerating Prisma Client, the authenticated
`/api/academic` endpoint provides year enrollments, subject sections, dated
student and teacher memberships, units, teaching lessons, tasks, submissions,
attendance and recurring timetable slots. The current UI has not been redesigned
to use these resources. Existing `Class` records remain homerooms and existing
`Lesson` records remain legacy timetable slots; no historical years or section
memberships are inferred from old data. Legacy exams, results and attendance
remain separate from the new tasks, submissions and section attendance.

The endpoint uses the existing signed-in session and returns `{ "data": ... }`
or `{ "error": ... }`. `GET /api/academic` lists accessible sections;
`?sectionId=...` returns section details; `?studentId=...` returns year
enrollments. Add `view=sections`, `view=submissions`, or `view=attendance` to
the student query for its historical records. `?view=catalog` provides
reference data to administrators. Students and parents see only
their own linked records and published tasks; attendance notes are staff-only.
Teachers can see and manage content, attendance and submitted work only in
sections where they currently have a dated assignment. Administrators can
manage the school's campus. Staff do not have access to this API.
When an academic year ends, its sections disappear from student, parent and
teacher section views and teachers cannot edit them. Administrators retain
access; students and parents retain their own history through the student
history queries. The year-end boundary uses the end of the academic year's
UTC end date.

Administrators can use `set-programme-grades` to select the grades offered by
a programme, and `set-section-grades` to select one or
more eligible grades for a subject section. An empty selection means unrestricted:
the programme's grade range still applies, and an unrestricted section
accepts all eligible programme grades. Grade restrictions cannot be changed in
a way that excludes existing classes or active or future enrollments. The Grades
& Levels screen requires at least one selected grade for each programme with
eligible grades, and saves the selections together. An academic section
may therefore contain students from multiple selected grades. Existing records
are not assigned grades automatically. Programme mappings are returned by
`?view=catalog`; section grade selections are returned in section queries.

Academic Terms supports manually selected school-wide and programme calendars.
Programme tabs show enabled programmes whose parent curricula are active; inactive programmes with saved
years remain accessible under Inactive programme calendars. For a programme,
the current programme calendar takes precedence, followed by the school calendar.
The catalog includes `programmeId` on
years and `effectiveCurrentYears` for each available programme.
The catalog's `campusProgrammes` lists availability and grade ranges
for each programme; `programmes` is their union.
Current or date-overlapping new sections and enrollments must use the
effective current year; explicitly selected historical and future years remain
available. Switching a calendar never moves existing enrollments, sections,
tasks or terms. Existing classes remain usable, but placing students in new
classes using a different year requires matching year enrollments.
Terms do not need to be continuous, and the current year never changes
automatically.

Global administrators can start each current academic year explicitly after
setup; existing years remain unstarted after upgrade. Starting a year is
permanent and locks its year/term dates and term creation, and locks existing
programme grade ranges. A global administrator
can make a correction by confirming it and recording a 10–500 character
reason; changes to a started range also require a correction.
Before/after values and correction reasons are audited. Name-only calendar
corrections do not require an exception. Narrowing a range cannot exclude its linked
programme grades, sections, year enrollments or classes. Starting does not
automatically select a current year or move existing records. Selecting a
different current year remains a separate operation. New or reassigned legacy
classes must also use a grade within their programme's range; existing
assignments can still be edited without changing their programme or grade.

Students can have multiple linked guardians. Existing parent links are copied
into the new relation during migration. Administrators can list links with
`?studentId=...&view=guardians` and use `link-guardian` or `unlink-guardian`
with `studentId` and `parentId`. All linked guardians have the same access to
that child's records. Campus administrators may manage a guardian only when
their home campus and all linked children are within their assigned campuses;
otherwise a global administrator must make the change. The existing student
form still edits one legacy primary parent; replacing that parent removes the
old primary link but retains other guardian links. Removing the primary through
the API promotes another linked guardian. The UI does not yet manage all links.

The database rejects guardian links across schools and overlapping year
enrollments, section enrollments, or teacher assignments. It also checks
school/campus consistency for new academic enrollments and sections. The
migration requires the PostgreSQL `btree_gist` extension and fails if existing
records conflict; review and resolve conflicts before applying it. These
constraints do not replace application authorization or validate every legacy
table and every possible concurrent direct SQL operation.

To inspect legacy data without creating academic records, run:

```powershell
node scripts\preview-legacy-academic.mjs --school <school-id>
```

The command emits one JSON line per active student with the current-year and
programme references and possible blockers, followed by legacy record counts.
It is a read-only diagnostic, not an import plan or a consistent snapshot;
rerun it before making decisions. It does not infer historical years,
memberships, grades or attendance.

Send `POST /api/academic` with `Content-Type: application/json` and an `action`
from [`contracts.ts`](src/lib/academic/contracts.ts). The contract specifies
required fields and supported commands: creating and ending year enrollments,
creating and renaming sections, enrolling students, assigning teachers, ending
memberships, creating and editing units, lessons, tasks and timetable slots,
submitting work, recording grades, and recording attendance. A valid browser
Origin must match the request host and protocol. Dates with times use ISO 8601
with a timezone; attendance dates are `YYYY-MM-DD` and are stored as UTC dates.
Create commands return 201; other successful commands return 200. Validation
failures, permission denials, and conflicts return 400, 403/404, and 409.
Changing a submitted task's maximum score or due date is blocked; grades retain
the programme scale captured at grading time.

A current year enrollment must match the student's current grade and homeroom.
End the enrollment before changing the current homeroom through the legacy UI.
Archiving a student ends their memberships while
retaining history; restoring does not automatically re-enroll them in subject
sections. A parent can still view their linked child's historical submissions
and section attendance. School checks are enforced by the API in
addition to selected database constraints; direct SQL imports must enforce the
same rules and are not a supported way to bypass authorisation.

The academic API and legacy screens enforce role and relationship scopes:
teachers see students in their assigned legacy classes/homerooms or current
subject sections; students see their own records; parents see their linked
children. Teachers can record legacy attendance for their own lessons or
supervised homerooms. General staff cannot access student profiles, results,
attendance or parent directories. The two academic models remain separate, so
legacy lesson assignments do not create subject-section assignments.

Academic commands, guardian changes and finance transaction
changes write audit entries in the same transaction. Guardian changes, academic
score and attendance changes and finance transactions include
selected before/after fields; free-text submissions, passwords and comments are
not copied into these snapshots. Some legacy and settings actions still write
audit entries separately or omit before/after details. Auditing is therefore
not yet complete for every sensitive write.

### My Profile

Open the account menu in the header to edit your name or sign-in email, or to
log out. Changing your email requires your current password; your role
remains managed by an administrator.

### School theme

Global Admins choose the school theme under School Settings → Appearance. The
selection applies to every user in that school. On the login page, the school's
theme appears once the school is selected only when multi-tenant mode is off.

### Browser database administration

The optional pgAdmin service listens only on this computer at
http://localhost:5050. Create its login file once, then start it:

```powershell
node -e "require('fs').writeFileSync('.env.pgadmin', 'PGADMIN_DEFAULT_EMAIL=admin@edupro.com\nPGADMIN_DEFAULT_PASSWORD=' + require('crypto').randomBytes(24).toString('hex') + '\n', {flag:'wx'})"
docker compose --profile tools up -d pgadmin
Get-Content .env.pgadmin
```

In pgAdmin, register a server with host `db`, port `5432`, maintenance database
`edupro`, and the PostgreSQL credentials in `docker-compose.yml`. These are
different from the pgAdmin login. pgAdmin stores its settings in the
`pgadmin-data` volume; changing the login file later does not reset its account.
Use Prisma migrations for schema changes so the app's schema stays in sync.

### Local database backups

On the current Windows installation, Task Scheduler runs **Schoolama Daily
Database Backup** at 08:00 local time while the configured Windows user is
signed in. Missed runs are started when available, but a failed run is not
retried automatically; Docker and `edupro-db` must be running. The task runs
`scripts\backup-database.ps1`, verifies that the dump can be read by
`pg_restore`, and deletes only its own backup files older than 30 days.
Check the task's Last Run Result regularly (zero means success). A local dump
was also restored and checked in a separate temporary database.

The backups are stored in `%LOCALAPPDATA%\Schoolama\Backups` with access
restricted to the Windows user who configured them. They contain sensitive
school data, are **not encrypted by the script**, and do not protect against
loss of this computer. Maintain a separately encrypted off-device backup and
periodically test a restore. The task only exists on the computer where it was
registered; deployments elsewhere require their own backup setup.

To run a backup manually on this installation:

```powershell
.\scripts\backup-database.ps1
```

Never restore directly over the live database without an approved recovery
plan. First restore and validate a copy in a separate database.

## Project structure

**Rule:** if it is about one entity (teachers, students, ...), it lives in that entity's folder under `src/app/(app)/`. If every entity uses it, it lives in `src/shared/`.

```
src/
  app/(app)/                    Signed-in area (layout = sidebar + header)
    teachers/
      page.tsx                  list page          /teachers
      new/page.tsx              add form           /teachers/new
      [id]/page.tsx             single page        /teachers/<id>
      [id]/edit/page.tsx        edit form          /teachers/<id>/edit
      definition.tsx            columns, form fields, database logic
      access.ts                 who can read or write, what each role sees
    students/                   same as teachers (has a single page too)
    classes/ lessons/ ...       list, forms, definition, access
                                (parents, users, subjects, exams, assignments,
                                 results, attendance, events, announcements)
    admin/
      campus-settings/ settings/ page.tsx + actions.ts each
      curricula/ finance/
      shared.ts                 helpers for the admin actions
    page.tsx                    dashboard (home)
  app/login/                    login page + actions
  app/api/                      health check, logout
  shared/                       generic list/form/save engine used by every entity
    ResourceList.tsx            table, search, sort, pagination
    ResourceNew.tsx, ResourceEdit.tsx, ResourceForm.tsx
    actions.ts                  save + delete
    types.ts, helpers.tsx, options.ts, registry.ts, access.ts
  components/                   shared UI: layout/ (sidebar, account menu), dashboard/ (charts, calendars)
  lib/                          auth/ (session, roles, permissions, context), db.ts, utils.ts
  middleware.ts                 login + role check on every request
prisma/                         schema.prisma, migrations/, seeds/ (demo data, production bootstrap)
scripts/                        smoke.mjs (route access)
docs/design-reference/          screenshots the UI was modelled on
Dockerfile, docker-compose.yml (dev database), docker-compose.prod.yml
```

The old `/list/...` addresses redirect to the new ones (for example `/list/teachers` → `/teachers`).

### Where do I edit...?

| I want to change                                        | Open                                                                            |
| ------------------------------------------------------- | ------------------------------------------------------------------------------- |
| Columns, sorting or search of one list (e.g. teachers)  | `src/app/(app)/teachers/definition.tsx`                                         |
| Add/edit form fields of one entity                      | the same `definition.tsx` (`fields`)                                            |
| Save/delete rules and database writes of one entity     | the same `definition.tsx` (`create`, `update`, `remove`)                        |
| Who can open or edit an entity, and what each role sees | `src/app/(app)/teachers/access.ts`                                              |
| The single teacher / student page                       | `src/app/(app)/teachers/[id]/page.tsx`, `students/[id]/page.tsx`                |
| How **every** list looks (table, buttons, paging)       | `src/shared/ResourceList.tsx`                                                   |
| How **every** add/edit form looks                       | `src/shared/ResourceForm.tsx`                                                   |
| Dashboard                                               | `src/app/(app)/page.tsx`                                                        |
| Sidebar menu                                            | `src/app/(app)/layout.tsx`                                                      |
| School settings overview and navigation                 | `src/app/(app)/admin/settings/page.tsx`, `src/app/(app)/admin/settings/menu.ts` |
| School settings form                                    | `src/app/(app)/admin/settings/school/page.tsx`                                  |
| Curricula, finance                                      | `src/app/(app)/admin/<name>/page.tsx`                                           |
| Login page                                              | `src/app/login/page.tsx`                                                        |
| Colours and fonts                                       | `src/app/globals.css`                                                           |
| Database tables                                         | `prisma/schema.prisma` (then `npm run db:migrate`)                              |

### Adding a new list entity

1. Create `src/app/(app)/<name>/` with `definition.tsx` and `access.ts` (copy a similar entity, e.g. `subjects`).
2. Add the three route files (`page.tsx`, `new/page.tsx`, `[id]/edit/page.tsx`); each is a few lines that render `ResourceList`, `ResourceNew` or `ResourceEdit` with your definition (copy from `subjects`).
3. Register it in `src/shared/registry.ts` and `src/shared/access.ts`.
4. Add a menu entry in `src/app/(app)/layout.tsx`.

## Architecture

- **Authentication** – email + bcrypt password, signed JWT in an HttpOnly cookie ([`src/lib/auth/session.ts`](src/lib/auth/session.ts)), login rate-limiting (5 tries per client and 10 per account in 15 minutes, [`src/lib/auth/login-limit.ts`](src/lib/auth/login-limit.ts)), 8h sessions. Security headers, including the content security policy, are set in [`next.config.ts`](next.config.ts); allow any new external script, style or connection there.
- **Middleware** ([`src/middleware.ts`](src/middleware.ts)) – verifies the session on every request, enforces role-based route access ([`src/lib/auth/permissions.ts`](src/lib/auth/permissions.ts)), adds security headers.
- **One school, one campus** – `School` → `Campus`. The app uses the school's first active campus; every record keeps its `campusId`, so multiple campuses can be added later. Other existing campus rows stay in the database but are hidden. Use _School Profile_ for the contact details and _Grades & Levels_ to manage the year groups. Only global admins create or manage global and campus admins. Existing sessions are signed out when their account is disabled or its role changes.
- **Data boundaries** – students, classes, subjects, teaching activities, attendance, results and transactions belong to the campus. Academic years are school-wide or programme-specific. Curricula, programme settings and grading boundaries are school-wide. Database foreign keys do not enforce every cross-table campus consistency rule, so imports and direct database edits must preserve these boundaries.- **Student archival** – administrators can archive and restore students from the Students list. Archiving preserves their student record, results, attendance and transfer history, removes them from active rosters and disables their login; linked parents retain access to history. Restoring returns the student to their previous login-enabled state. Database restrictions prevent indirect deletion of student history through account, student or assessment deletion, but authorised users can still directly delete individual result and attendance records.
- **Data access rules** – [`src/lib/auth/context.ts`](src/lib/auth/context.ts) combines the campus filter with the role filter (teachers see what they teach, students their own class, parents their children). The per-entity role rules are in each entity's `access.ts`. Always build queries with `scoped()` so filters cannot be overridden.
- **Configurable school** – school configuration includes colours, currency, terms, school day and module toggles; colours are applied as CSS variables. These settings are not currently editable on the school information page.
- **School information and branding** – super admins can save contact details, IB code, session and language preferences, a login message, and separate school, navigation and print logos under _School Settings → Name, Address & Logo_. PNG, JPEG and GIF uploads are stored in PostgreSQL (maximum 200 KB each); include the database in backups. The print logo is stored for future reports. Session, language, grammar and time zone preferences do not generate calendars, translate or check text, or automatically convert existing dates. School names and enabled login messages are public at sign-in only when multi-tenant mode is off.
- **Curricula** – `Curriculum` → `Programme` (IB: PYP/MYP/DP; Cambridge: Primary/Lower Secondary/IGCSE/A Level) → `GradeBoundary`. Classes are linked to a programme, and result percentages are converted to the programme's grade (IB 1–7, Cambridge A*–U / 0–6). Boundaries are editable under _Curricula & Grading_.
- **Key Academic Functions** – school-wide administrators configure programme names, grade ranges and activation. An unavailable programme prevents new academic setup, while existing teaching and historical records remain available. An inactive parent curriculum prevents new setup. Programme changes are audited.
- **Result grade snapshots** – new results and first-time task grades retain the school's grading scale. Score corrections use the saved scale; changing a snapshotted result's assessment or student captures the new scale. Older results without snapshots continue to use the school scale when available.
- **Generic CRUD** – each entity folder holds its own `definition.tsx` and `access.ts`; [`src/shared/`](src/shared) is the engine that renders the lists and forms and saves the data. Submitted foreign keys are re-validated against campus and role.

## Scripts

| Command                                       | Purpose                                                                                           |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| `npm run dev` / `build` / `start`             | Next.js                                                                                           |
| `npm run typecheck` / `lint`                  | TypeScript and ESLint                                                                             |
| `npm run db:migrate` / `db:seed` / `db:reset` | Prisma                                                                                            |
| `node scripts/smoke.mjs`                      | Role route access test against a running server (`BASE` env var, default `http://localhost:3100`) |
| `node scripts/scope-check.mjs`                | Counts the rows each role sees on the main lists (`BASE` default `http://localhost:3000`)         |

Type-checking excludes the production `.next` directory so its potentially older
generated route types do not conflict with the development preview's types.

## Production deployment

```powershell
copy .env.production.example .env.production   # fill in DB_PASSWORD, AUTH_SECRET, ADMIN_EMAIL, ADMIN_PASSWORD (12+ chars)
docker compose -f docker-compose.prod.yml --env-file .env.production up -d --build
```

This starts PostgreSQL, runs migrations and a one-time bootstrap (school, one campus, grades 1-12, IB and Cambridge curricula, and your super admin; **no demo data**), then serves the app on port 3000. Health check: `/api/health`.

Before going live:

- Put a TLS reverse proxy (Caddy, nginx or a cloud load balancer) in front of port 3000. Session cookies are `Secure`, so login only works over HTTPS (`COOKIE_SECURE=false` is for plain-HTTP testing only).
- Do not run `npx prisma db seed` in production; it creates demo accounts with a known password.
- Back up the `edupro-data` volume (for example `pg_dump` on a schedule).
- Login rate-limiting is in memory; with more than one app instance, move it to Redis.
- Upgrade: pull the new code and re-run the same `up -d --build` command; migrations apply automatically.
