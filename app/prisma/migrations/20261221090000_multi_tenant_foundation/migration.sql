-- Multi-tenant foundation: Organization, scoped role assignments, audit organization.
-- Expand + backfill only: nothing is dropped or renamed, existing behaviour is unchanged.

-- CreateEnum
CREATE TYPE "ScopeType" AS ENUM ('ORGANIZATION', 'SCHOOL', 'CAMPUS');

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "settings" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RoleAssignment" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "scope" "ScopeType" NOT NULL,
    "organizationId" TEXT NOT NULL,
    "schoolId" TEXT,
    "campusId" TEXT,
    "scopeKey" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdById" TEXT,

    CONSTRAINT "RoleAssignment_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "School" ADD COLUMN "organizationId" TEXT;
ALTER TABLE "AuditLog" ADD COLUMN "organizationId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Organization_slug_key" ON "Organization"("slug");
CREATE INDEX "RoleAssignment_userId_active_idx" ON "RoleAssignment"("userId", "active");
CREATE INDEX "RoleAssignment_organizationId_idx" ON "RoleAssignment"("organizationId");
CREATE UNIQUE INDEX "RoleAssignment_userId_role_scopeKey_key" ON "RoleAssignment"("userId", "role", "scopeKey");
CREATE INDEX "School_organizationId_idx" ON "School"("organizationId");
CREATE INDEX "AuditLog_organizationId_createdAt_idx" ON "AuditLog"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_campusId_fkey" FOREIGN KEY ("campusId") REFERENCES "Campus"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "School" ADD CONSTRAINT "School_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The scope decides which ids are present and what the unique scope key looks like.
ALTER TABLE "RoleAssignment" ADD CONSTRAINT "RoleAssignment_scope_shape_check" CHECK (
  ("scope" = 'ORGANIZATION' AND "schoolId" IS NULL AND "campusId" IS NULL
    AND "scopeKey" = 'ORGANIZATION:' || "organizationId")
  OR ("scope" = 'SCHOOL' AND "schoolId" IS NOT NULL AND "campusId" IS NULL
    AND "scopeKey" = 'SCHOOL:' || "schoolId")
  OR ("scope" = 'CAMPUS' AND "schoolId" IS NOT NULL AND "campusId" IS NOT NULL
    AND "scopeKey" = 'CAMPUS:' || "campusId")
);

-- Legacy code creates schools without an organization: give each its own.
CREATE FUNCTION school_default_organization() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE org_id TEXT := gen_random_uuid()::text;
BEGIN
  INSERT INTO "Organization" ("id", "name", "slug")
  VALUES (org_id, NEW."name", 'org-' || replace(org_id, '-', ''));
  NEW."organizationId" := org_id;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "School_default_organization"
BEFORE INSERT ON "School"
FOR EACH ROW WHEN (NEW."organizationId" IS NULL)
EXECUTE FUNCTION school_default_organization();

-- An assignment must point at a school of its organization and a campus of its school.
CREATE FUNCTION validate_role_assignment() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."schoolId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "School" WHERE "id" = NEW."schoolId" AND "organizationId" = NEW."organizationId"
  ) THEN
    RAISE EXCEPTION 'Role assignment school is not in its organization' USING ERRCODE = '23503';
  END IF;
  IF NEW."campusId" IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM "Campus" WHERE "id" = NEW."campusId" AND "schoolId" = NEW."schoolId"
  ) THEN
    RAISE EXCEPTION 'Role assignment campus is not in its school' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "RoleAssignment_validate"
BEFORE INSERT OR UPDATE ON "RoleAssignment"
FOR EACH ROW EXECUTE FUNCTION validate_role_assignment();

-- Moving a school to another organization would orphan its scoped assignments.
CREATE FUNCTION protect_school_organization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM "RoleAssignment" WHERE "schoolId" = OLD."id") THEN
    RAISE EXCEPTION 'Cannot move a school with role assignments to another organization' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "School_protect_organization"
BEFORE UPDATE OF "organizationId" ON "School"
FOR EACH ROW WHEN (OLD."organizationId" IS DISTINCT FROM NEW."organizationId")
EXECUTE FUNCTION protect_school_organization();

-- Every audit writer gets the organization without code changes.
CREATE FUNCTION audit_log_organization() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT "organizationId" INTO NEW."organizationId" FROM "School" WHERE "id" = NEW."schoolId";
  RETURN NEW;
END;
$$;

CREATE TRIGGER "AuditLog_organization"
BEFORE INSERT ON "AuditLog"
FOR EACH ROW WHEN (NEW."organizationId" IS NULL AND NEW."schoolId" IS NOT NULL)
EXECUTE FUNCTION audit_log_organization();

-- Backfill: one organization per existing school.
WITH created AS (
  SELECT "id" AS school_id, "name", gen_random_uuid()::text AS org_id FROM "School" WHERE "organizationId" IS NULL
), inserted AS (
  INSERT INTO "Organization" ("id", "name", "slug")
  SELECT org_id, "name", 'org-' || replace(org_id, '-', '') FROM created
  RETURNING "id"
)
UPDATE "School" s SET "organizationId" = created.org_id FROM created WHERE s."id" = created.school_id;

UPDATE "AuditLog" a SET "organizationId" = s."organizationId"
FROM "School" s WHERE a."schoolId" = s."id" AND a."organizationId" IS NULL;

-- Backfill: global administrators are school-wide; everyone else is campus-scoped
-- to their home campus and to each extra campus assignment.
INSERT INTO "RoleAssignment" ("id", "userId", "role", "scope", "organizationId", "schoolId", "campusId", "scopeKey")
SELECT gen_random_uuid()::text, u."id", u."role", 'SCHOOL', s."organizationId", s."id", NULL, 'SCHOOL:' || s."id"
FROM "User" u JOIN "School" s ON s."id" = u."schoolId"
WHERE u."role" = 'SUPER_ADMIN'
ON CONFLICT DO NOTHING;

INSERT INTO "RoleAssignment" ("id", "userId", "role", "scope", "organizationId", "schoolId", "campusId", "scopeKey")
SELECT gen_random_uuid()::text, x."userId", x."role", 'CAMPUS', s."organizationId", s."id", x."campusId", 'CAMPUS:' || x."campusId"
FROM (
  SELECT u."id" AS "userId", u."role", u."campusId", u."schoolId" FROM "User" u
  WHERE u."role" <> 'SUPER_ADMIN' AND u."campusId" IS NOT NULL
  UNION
  SELECT u."id", u."role", uc."campusId", u."schoolId" FROM "User" u
  JOIN "UserCampus" uc ON uc."userId" = u."id" WHERE u."role" <> 'SUPER_ADMIN'
) x
JOIN "Campus" c ON c."id" = x."campusId" AND c."schoolId" = x."schoolId"
JOIN "School" s ON s."id" = c."schoolId"
ON CONFLICT DO NOTHING;
