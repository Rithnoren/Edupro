UPDATE "Programme" p
SET
  "gradeFrom" = CASE p."code"
    WHEN 'PRIMARY' THEN 1
    WHEN 'LOWER_SEC' THEN 7
    WHEN 'IGCSE' THEN 10
    WHEN 'A_LEVEL' THEN 12
    ELSE p."gradeFrom"
  END,
  "gradeTo" = CASE p."code"
    WHEN 'PRIMARY' THEN 6
    WHEN 'LOWER_SEC' THEN 9
    WHEN 'IGCSE' THEN 11
    WHEN 'A_LEVEL' THEN 13
    ELSE p."gradeTo"
  END
FROM "Curriculum" c
WHERE p."curriculumId" = c."id"
  AND c."code" = 'CAMBRIDGE'
  AND p."code" IN ('PRIMARY', 'LOWER_SEC', 'IGCSE', 'A_LEVEL');

INSERT INTO "Grade" ("id", "campusId", "level", "name")
SELECT
  md5(random()::text || clock_timestamp()::text || c."id"),
  c."id",
  13,
  'Grade 13'
FROM "Campus" c
WHERE c."active" = true
ON CONFLICT ("campusId", "level") DO NOTHING;
