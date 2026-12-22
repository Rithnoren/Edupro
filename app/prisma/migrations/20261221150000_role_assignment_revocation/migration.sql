-- Once a user is managed by role assignments, deleting or deactivating the
-- last assignment must not restore their legacy role.
BEGIN;
LOCK TABLE "RoleAssignment" IN SHARE ROW EXCLUSIVE MODE;

ALTER TABLE "User" ADD COLUMN "managedRoleAssignments" BOOLEAN NOT NULL DEFAULT false;

UPDATE "User" u SET "managedRoleAssignments" = true
WHERE EXISTS (SELECT 1 FROM "RoleAssignment" a WHERE a."userId" = u."id");

CREATE FUNCTION mark_managed_role_assignments() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE "User" SET "managedRoleAssignments" = true
  WHERE "id" = NEW."userId" AND NOT "managedRoleAssignments";
  RETURN NEW;
END;
$$;

CREATE TRIGGER "RoleAssignment_mark_managed"
AFTER INSERT OR UPDATE OF "userId" ON "RoleAssignment"
FOR EACH ROW EXECUTE FUNCTION mark_managed_role_assignments();

CREATE FUNCTION protect_managed_role_assignments() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."managedRoleAssignments" AND NOT NEW."managedRoleAssignments" THEN
    RAISE EXCEPTION 'Cannot restore legacy access for a managed user';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "User_protect_managed_role_assignments"
BEFORE UPDATE OF "managedRoleAssignments" ON "User"
FOR EACH ROW EXECUTE FUNCTION protect_managed_role_assignments();

COMMIT;
