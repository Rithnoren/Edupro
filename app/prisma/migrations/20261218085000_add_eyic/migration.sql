INSERT INTO "Curriculum" ("id", "schoolId", "code", "name", "active")
SELECT md5(random()::text || clock_timestamp()::text), "id", 'EARLY_YEARS', 'Early Years', true
FROM "School"
ON CONFLICT ("schoolId", "code") DO UPDATE SET "active" = true;

INSERT INTO "Programme" ("id", "curriculumId", "code", "name", "shortName", "active", "gradeFrom", "gradeTo")
SELECT
  md5(random()::text || clock_timestamp()::text),
  c."id",
  'EYIC',
  'Early Years International Curriculum',
  'EYIC',
  true,
  -2,
  0
FROM "Curriculum" c
WHERE c."code" = 'EARLY_YEARS'
ON CONFLICT ("curriculumId", "code") DO UPDATE SET
  "name" = EXCLUDED."name",
  "shortName" = EXCLUDED."shortName",
  "active" = true,
  "gradeFrom" = -2,
  "gradeTo" = 0;

INSERT INTO "Grade" ("id", "campusId", "level", "name")
SELECT
  md5(random()::text || clock_timestamp()::text || c."id" || g."level"),
  c."id",
  g."level",
  g."name"
FROM "Campus" c
CROSS JOIN (VALUES (-2, 'Nursery'), (-1, 'Pre-K'), (0, 'Kindergarten')) AS g("level", "name")
WHERE c."active" = true
ON CONFLICT ("campusId", "level") DO NOTHING;
