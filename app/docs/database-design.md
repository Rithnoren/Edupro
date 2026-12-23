# Database design and relationships

This document describes the **current implementation**: a single-campus app by
default, with an opt-in multi-tenant mode. The authoritative model and column types
are in [schema.prisma](../prisma/schema.prisma); additional PostgreSQL
constraints and triggers are in [migrations](../prisma/migrations).

## Architecture and scope

- One PostgreSQL database holds all tenants. `Organization` is the tenant
  boundary; each `School` belongs to one organization and owns its `Campus`
  rows. The target design and decisions are in
  [multi-tenant-architecture.md](multi-tenant-architecture.md).
- By default (`MULTI_TENANT_ENABLED` unset) the app runs one school with one
  campus: the school's first active campus (oldest first), resolved in
  `getCtx()` in `src/lib/auth/context.ts`. Other `Campus` rows are kept but
  hidden and unreachable from the app.
- With `MULTI_TENANT_ENABLED=true`, `getCtx()` resolves the campus, school and
  role from the user's chosen context (see [Tenancy](#tenancy)). Every existing
  page and query keeps scoping by `ctx.schoolId` and `ctx.activeCampusId`.
- The schema carries `campusId` on operational records and a `UserCampus`
  table. No settings are stored per campus except the contact details in
  `Campus.settings` and, in multi-tenant mode, sparse overrides in
  `Campus.settings.overrides`.
- `School` owns `Campus`, `User`, `Curriculum`, and `AcademicYear` records.
  Most operational records belong to the campus either directly or through a
  related record.
- The database has some school/campus integrity checks, but they do not cover
  every legacy relationship or replace application authorization. See
  [Integrity and lifecycle](#integrity-and-lifecycle).

### Tenancy

```mermaid
erDiagram
    Organization ||--o{ School : has
    Organization ||--o{ RoleAssignment : scopes
    School o|--o{ RoleAssignment : "school scope"
    Campus o|--o{ RoleAssignment : "campus scope"
    User ||--o{ RoleAssignment : holds
```

- `School.organizationId` is nullable in Prisma, but a `BEFORE INSERT` trigger
  creates an organization when none is supplied and the migration backfilled
  every existing school, so it is always populated.
- `RoleAssignment` grants a legacy `Role` over an ORGANIZATION, SCHOOL or
  CAMPUS scope. A check constraint ties `scope`, the ids and `scopeKey`
  together; a trigger requires the school to belong to the organization and the
  campus to belong to the school; a second trigger stops a school with
  assignments from moving to another organization.
- A user who has never had a role assignment falls back to the legacy mapping of
  `User.role`, `User.campusId` and `UserCampus`. `User.managedRoleAssignments`
  is set for existing assignments by migration and by a database trigger for new
  assignments; it cannot be cleared. Deactivating or deleting assignments does
  not restore legacy access. Guardians independently reach the campuses of
  their linked children in the same school, unless their account is inactive.
- `AuditLog.organizationId` is filled by a trigger from `schoolId`.
- The active campus is kept in the signed `edupro_context` cookie and
  revalidated against these tables on every request.

### Settings and calendar resolution

`School.settings` is a JSON value rather than a settings table. The school
theme is `School.settings.theme`, profile preferences (languages, logos, login
message) are under `School.settings.schoolProfile`, and the time zone is
`School.timezone`. Language and time zone are saved preferences: they do not
translate the application or convert dates. Programme activation and grade
ranges are `Programme.active`, `gradeFrom` and `gradeTo`; grading scales are
`GradeBoundary` rows. Grade mappings, sections, enrollments and classes must
remain within the programme's range. A started year requires an audited
correction to change a range.

Campus overrides resolve campus, then school, then system default through the
registry in `src/lib/settings/registry.ts`. Branding, entitlements and grading
are not overridable; the settings service rejects writes to them.

New result and task-grade snapshots capture the programme's scale; existing
snapshots retain their saved scale and older results without snapshots use the
current scale.

Academic calendar resolution: the programme's current school-wide year takes
precedence, then the school-wide year. A current year is selected manually.
Existing academic records retain their original year when the selection
changes. `AcademicYear.campusId` remains in the schema, but campus-specific
years are not used or shown.

`CampusProgramme` records inherited school defaults and optional campus
overrides for each campus, programme and academic year. Database triggers
materialize combinations and refresh defaults until year-end; completed
offerings remain fixed. A later extension of a completed year does not unlock
them. Defaults for years already ended at migration are marked as historical
estimates. Legacy classes, subjects and programme-grade mappings have no year;
the academic enrollment and section operations check the selected year's
offering. The API does not currently expose campus-specific academic years.

## Entity-relationship diagrams

The diagrams use Mermaid crow's-foot notation. `||` means exactly one, `o|`
zero or one, and `o{` zero or many. Relationships are grouped into views;
entities appearing in several diagrams are the same tables. The dictionary
below also lists foreign-key columns not shown as separate diagram edges.

### Organization and configuration

```mermaid
erDiagram
    Organization ||--o{ School : has
    School ||--o{ Campus : has
    School ||--o{ User : has
    Campus o|--o{ User : "home campus"
    User ||--o{ UserCampus : assigned
    Campus ||--o{ UserCampus : includes
    School ||--o{ Curriculum : offers
    Curriculum ||--o{ Programme : contains
    Programme ||--o{ GradeBoundary : defines
    School ||--o{ AcademicYear : owns
    Campus o|--o{ AcademicYear : overrides
    Programme o|--o{ AcademicYear : "optional programme"
    AcademicYear ||--o{ AcademicTerm : contains
```

### People, campuses, and year groups

```mermaid
erDiagram
    User ||--o| Teacher : "teacher profile"
    User ||--o| Parent : "parent profile"
    User ||--o| Student : "student profile"
    Campus ||--o{ Teacher : has
    Campus ||--o{ Parent : has
    Campus ||--o{ Student : has
    Campus ||--o{ Grade : has
    Campus ||--o{ Class : has
    Grade ||--o{ Class : contains
    Grade ||--o{ Student : "current grade"
    Class ||--o{ Student : "current homeroom"
    Programme o|--o{ Class : uses
    Teacher o|--o{ Class : supervises
    Parent o|--o{ Student : "legacy primary parent"
    Parent ||--o{ StudentGuardian : linked
    Student ||--o{ StudentGuardian : linked
    Student ||--o{ StudentTransfer : has
    Campus ||--o{ StudentTransfer : from
    Campus ||--o{ StudentTransfer : to
```

### Academic enrollment and sections

```mermaid
erDiagram
    Campus ||--o{ StudentYearEnrollment : has
    Student ||--o{ StudentYearEnrollment : has
    AcademicYear ||--o{ StudentYearEnrollment : contains
    Programme ||--o{ StudentYearEnrollment : uses
    Grade ||--o{ StudentYearEnrollment : uses
    Class o|--o{ StudentYearEnrollment : homeroom
    Campus ||--o{ SubjectSection : has
    AcademicYear ||--o{ SubjectSection : contains
    Programme ||--o{ SubjectSection : uses
    Subject ||--o{ SubjectSection : teaches
    Programme ||--o{ ProgrammeGrade : maps
    Grade ||--o{ ProgrammeGrade : mapped
    SubjectSection ||--o{ SectionGrade : maps
    Grade ||--o{ SectionGrade : mapped
    SubjectSection ||--o{ SectionEnrollment : has
    Student ||--o{ SectionEnrollment : joins
    SubjectSection ||--o{ SectionTeacher : has
    Teacher ||--o{ SectionTeacher : assigned
```

### Teaching, tasks, and section attendance

```mermaid
erDiagram
    SubjectSection ||--o{ TeachingUnit : contains
    SubjectSection ||--o{ TeachingLesson : contains
    TeachingUnit o|--o{ TeachingLesson : groups
    SubjectSection ||--o{ AcademicTask : contains
    TeachingUnit o|--o{ AcademicTask : groups
    TeachingLesson o|--o{ AcademicTask : includes
    AcademicTerm o|--o{ AcademicTask : contains
    AcademicTask ||--o{ TaskSubmission : receives
    Student ||--o{ TaskSubmission : submits
    SubjectSection ||--o{ SectionTimetableSlot : schedules
    SubjectSection ||--o{ SectionAttendance : records
    Student ||--o{ SectionAttendance : attends
    TeachingLesson o|--o{ SectionAttendance : "optional lesson"
    User ||--o{ SectionAttendance : records
```

### Legacy teaching and campus operations

```mermaid
erDiagram
    Campus ||--o{ Subject : has
    Programme o|--o{ Subject : uses
    Programme ||--o{ SubjectGroup : groups
    SubjectGroup o|--o{ Subject : contains
    Programme ||--o{ GradingScheme : grades
    Teacher }o--o{ Subject : teaches
    Campus ||--o{ Lesson : has
    Subject ||--o{ Lesson : taught
    Class ||--o{ Lesson : attends
    Teacher ||--o{ Lesson : teaches
    Campus ||--o{ Exam : has
    Lesson ||--o{ Exam : includes
    Campus ||--o{ Assignment : has
    Lesson ||--o{ Assignment : includes
    Campus ||--o{ Result : has
    Student ||--o{ Result : receives
    Exam o|--o{ Result : "optional exam"
    Assignment o|--o{ Result : "optional assignment"
    Campus ||--o{ Attendance : has
    Student ||--o{ Attendance : attends
    Lesson o|--o{ Attendance : "optional lesson"
    Campus ||--o{ Event : has
    Class o|--o{ Event : "optional class"
    Campus ||--o{ Announcement : has
    Class o|--o{ Announcement : "optional class"
    Campus ||--o{ Transaction : has
```

`Teacher` and `Subject` use Prisma's implicit many-to-many join table
`_SubjectToTeacher`. `AuditLog` has no declared foreign-key relationships and
therefore is not connected in these diagrams.

## Table and column dictionary

Names below match Prisma models and stored scalar columns. `?` means nullable.
Every table has an `id` primary key unless a composite primary key is shown.
Columns ending in `Id` are foreign keys only where a target is explicitly
listed; see the schema and migrations for types, defaults, indexes, and exact
referential actions.

### Organization and configuration

| Table             | Foreign keys / composite primary key                                                                 | Other stored columns                                                                                                                     |
| ----------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `School`          | `organizationId?` → `Organization`                                                                   | `name`, `logoUrl?`, `primaryColor`, `accentColor`, `timezone`, `currency`, `modules`, `settings`, `createdAt`                            |
| `Organization`    | —                                                                                                    | `name`, `slug` (unique), `active`, `settings`, `createdAt`                                                                               |
| `RoleAssignment`  | `userId` → `User`; `organizationId` → `Organization`; `schoolId?` → `School`; `campusId?` → `Campus` | `role`, `scope`, `scopeKey`, `active`, `createdAt`, `createdById?`                                                                       |
| `Campus`          | `schoolId` → `School`                                                                                | `name`, `code`, `address?`, `phone?`, `active`, `settings`, `createdAt`                                                                  |
| `AcademicYear`    | `schoolId` → `School`; `(campusId?, schoolId)` → `Campus`; `programmeId?` → `Programme`              | `name`, `startDate`, `endDate`, `current`, `startedAt?`, `offeringsLocked`                                                               |
| `AcademicTerm`    | `academicYearId` → `AcademicYear`                                                                    | `name`, `startDate`, `endDate`                                                                                                           |
| `Curriculum`      | `schoolId` → `School`                                                                                | `code`, `name`, `active`                                                                                                                 |
| `Programme`       | `curriculumId` → `Curriculum`                                                                        | `code`, `name`, `shortName?`, `active`, `gradeFrom`, `gradeTo`, `levelTerm` (grade or year)                                              |
| `CampusProgramme` | PK (`campusId`, `programmeId`, `academicYearId`), each referencing its named table                   | campus `active`, `gradeFrom?`, `gradeTo?`; captured school activation/range, `historicalEstimate`, `locked`, `updatedAt`, `updatedById?` |
| `GradeBoundary`   | `programmeId` → `Programme`                                                                          | `minPercent`, `grade`, `points?`, `descriptor?`                                                                                          |

### People and campus access

| Table             | Foreign keys / composite primary key                                                                                                                          | Other stored columns                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `User`            | `schoolId` → `School`; `campusId?` → `Campus`                                                                                                                 | `email`, `passwordHash`, `name`, `role`, `active`, `lastLoginAt?`, `createdAt`                              |
| `UserCampus`      | PK (`userId`, `campusId`); each references `User` and `Campus` respectively                                                                                   | —                                                                                                           |
| `Teacher`         | `userId` → `User`; `campusId` → `Campus`                                                                                                                      | `code`, `phone?`, `address?`, `sex`                                                                         |
| `Parent`          | `userId` → `User`; `campusId` → `Campus`                                                                                                                      | `phone?`, `address?`                                                                                        |
| `Student`         | `userId` → `User`; `campusId` → `Campus`; `gradeId` → `Grade`; `classId` → `Class`; `parentId?` → `Parent`                                                    | `code`, `phone?`, `address?`, `sex`, `birthday?`, `archivedAt?`, `archivedById?`, `archivedLoginWasActive?` |
| `StudentGuardian` | PK (`studentId`, `parentId`); both reference their respective tables. Composite identity/school FKs also use `studentUserId`, `parentUserId`, and `schoolId`. | `createdAt`                                                                                                 |
| `StudentTransfer` | `studentId` → `Student`; `fromCampusId` and `toCampusId` → `Campus`                                                                                           | `fromGrade`, `fromClass`, `toGrade`, `toClass`, `transferredAt`, `transferredById`                          |

`Student.parentId` is the legacy primary parent; `StudentGuardian` supports
multiple guardians. Database triggers synchronize and protect the primary
guardian link. `archivedById` and `transferredById` are stored identifiers,
not declared foreign keys.

### Grades and academic enrollment

| Table                   | Foreign keys / composite primary key                                                                                                                         | Other stored columns                 |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| `Grade`                 | `campusId` → `Campus`                                                                                                                                        | `level`, `name`                      |
| `Class`                 | `campusId` → `Campus`; `gradeId` → `Grade`; `programmeId?` → `Programme`; `supervisorId?` → `Teacher`                                                        | `name`, `capacity`                   |
| `Subject`               | `campusId` → `Campus`; `programmeId?` → `Programme`; `groupId?` → `SubjectGroup`                                                                             | `name`, `kind`, `levels`, `active`   |
| `SubjectGroup`          | `programmeId` → `Programme`                                                                                                                                  | `name`, `position`                   |
| `GradingScheme`         | PK (`programmeId`, `academicYearId`); `programmeId` → `Programme`; `academicYearId` → `AcademicYear`                                                         | `rules`, `updatedAt`, `updatedById?` |
| `StudentYearEnrollment` | `campusId` → `Campus`; `studentId` → `Student`; `academicYearId` → `AcademicYear`; `programmeId` → `Programme`; `gradeId` → `Grade`; `homeroomId?` → `Class` | `status`, `startDate`, `endDate?`    |
| `SubjectSection`        | `campusId` → `Campus`; `academicYearId` → `AcademicYear`; `programmeId` → `Programme`; `subjectId` → `Subject`                                               | `name`                               |
| `ProgrammeGrade`        | PK (`programmeId`, `gradeId`); `programmeId` → `Programme`; (`gradeId`, `campusId`) → `Grade`                                                                | —                                    |
| `SectionGrade`          | PK (`sectionId`, `gradeId`); (`sectionId`, `campusId`) → `SubjectSection`; (`gradeId`, `campusId`) → `Grade`                                                 | —                                    |
| `SectionEnrollment`     | `sectionId` → `SubjectSection`; `studentId` → `Student`                                                                                                      | `joinedAt`, `leftAt?`                |
| `SectionTeacher`        | `sectionId` → `SubjectSection`; `teacherId` → `Teacher`                                                                                                      | `startDate`, `endDate?`              |

`Class` is the legacy homeroom; `SubjectSection` is a separate, year-specific
teaching group. An empty set of `ProgrammeGrade` mappings means unrestricted
within the effective campus programme range, **not** that the programme is disabled at
the campus. Empty `SectionGrade` mappings similarly mean no additional
section-grade restriction.

### Teaching and assessment

| Table                  | Foreign keys / composite primary key                                                                                                   | Other stored columns                                                                        |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `TeachingUnit`         | `sectionId` → `SubjectSection`                                                                                                         | `title`                                                                                     |
| `TeachingLesson`       | `sectionId` → `SubjectSection`; `unitId?` → `TeachingUnit`                                                                             | `title`, `startsAt?`, `endsAt?`                                                             |
| `AcademicTask`         | `sectionId` → `SubjectSection`; `unitId?` → `TeachingUnit`; `teachingLessonId?` → `TeachingLesson`; `academicTermId?` → `AcademicTerm` | `title`, `type`, `maxScore?`, `dueAt?`, `published`                                         |
| `TaskSubmission`       | `taskId` → `AcademicTask`; `studentId` → `Student`                                                                                     | `status`, `score?`, `gradeLabel?`, `comment?`, `content?`, `gradeSnapshot?`, `submittedAt?` |
| `SectionTimetableSlot` | `sectionId` → `SubjectSection`                                                                                                         | `day`, `startTime`, `endTime`                                                               |
| `SectionAttendance`    | `sectionId` → `SubjectSection`; `studentId` → `Student`; `teachingLessonId?` → `TeachingLesson`; `recordedById` → `User`               | `date`, `period`, `status`, `note?`                                                         |

### Legacy records and operations

| Table          | Foreign keys / composite primary key                                                               | Other stored columns                                                                                                                        |
| -------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `Lesson`       | `campusId` → `Campus`; `subjectId` → `Subject`; `classId` → `Class`; `teacherId` → `Teacher`       | `name`, `day`, `startTime`, `endTime`                                                                                                       |
| `Exam`         | `campusId` → `Campus`; `lessonId` → `Lesson`                                                       | `title`, `startTime`, `endTime`, `maxScore`                                                                                                 |
| `Assignment`   | `campusId` → `Campus`; `lessonId` → `Lesson`                                                       | `title`, `startDate`, `dueDate`, `maxScore`                                                                                                 |
| `Result`       | `campusId` → `Campus`; `studentId` → `Student`; `examId?` → `Exam`; `assignmentId?` → `Assignment` | `score`, `gradeSnapshot?`, `createdAt`                                                                                                      |
| `Attendance`   | `campusId` → `Campus`; `studentId` → `Student`; `lessonId?` → `Lesson`                             | `date`, `present`                                                                                                                           |
| `Event`        | `campusId` → `Campus`; `classId?` → `Class`                                                        | `title`, `description`, `startTime`, `endTime`                                                                                              |
| `Announcement` | `campusId` → `Campus`; `classId?` → `Class`                                                        | `title`, `description`, `date`                                                                                                              |
| `Transaction`  | `campusId` → `Campus`                                                                              | `type`, `category`, `amount`, `date`                                                                                                        |
| `AuditLog`     | No declared FKs                                                                                    | `userId?`, `schoolId?`, `organizationId?` (trigger), `action`, `entity`, `entityId?`, `campusId?`, `beforeJson?`, `afterJson?`, `createdAt` |

Legacy `Lesson`, `Exam`, `Assignment`, `Result`, and `Attendance` are separate
from the newer section-based records. They are not automatically associated
with an academic year.

## Integrity and lifecycle

- School-scoped unique keys include campus code and curriculum code; programme
  codes are unique within a curriculum. User email is globally unique.
  Campus-scoped keys include grade level, class name, subject name, and student
  and teacher codes.
- Partial unique indexes allow at most one current year for each school-wide,
  campus, school-wide programme, or campus-programme scope. PostgreSQL also
  checks valid year/term date order and that a programme year belongs to its school.
- Composite foreign keys keep programme-grade and section-grade mappings in
  their campus. Additional composite constraints and triggers check selected
  school, campus, programme, subject, grade, homeroom, and section
  relationships in the newer academic structure. They do not enforce every
  possible legacy or concurrent direct-SQL invariant.
- `btree_gist` exclusion constraints prevent overlapping enrollment or
  assignment date ranges for the same student/year, student/section, or
  teacher/section. Other checks validate date ordering, section lesson
  consistency, scores, and timetable times.
- The application checks term containment and overlap, effective calendar,
  campus permissions, active programme/grade eligibility, and correction
  workflows. Do not rely on direct SQL to enforce application authorization.
- Foreign-key deletion behavior varies: some configuration/legacy children
  cascade, some optional references become null, and many historical academic
  references restrict deletion. Consult the schema and migrations before
  removing records. Student archiving is separate from deletion.
- School-wide and campus-wide historical grades and enrollments are not
  rewritten merely because a setting or current calendar changes.

## Current limitations

- Without `MULTI_TENANT_ENABLED` only one school with one campus is exposed.
  With it, users can choose among the campuses their assignments reach, but
  every page still works on one campus at a time: there is no "all campuses"
  view, no organization, school, campus or campus-programme administration
  screens, and student transfers between schools are not supported.
  Campus overrides are available through `/api/v1/settings` only; existing
  settings screens do not read them.
- Identity is still campus-keyed: `Teacher`, `Student` and `Parent` profiles
  have one `campusId`, and `User.email` is globally unique.
- Unused database structures remain in the schema, such as `StudentTransfer`
  and campus-specific `AcademicYear` rows. Old values in
  `School.settings.campusPolicy` are ignored.
- Row-level authorization is enforced by scoped application queries, even
  where database integrity constraints also exist. PostgreSQL row-level
  security is not used yet.
- Role-assignment revocation is enforced in multi-tenant mode only. Assignments
  deleted before the managed-user migration cannot be identified from the
  remaining data and require a pre-migration access review.
