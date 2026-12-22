CREATE TYPE "LevelTerm" AS ENUM ('GRADE', 'YEAR');

ALTER TABLE "Programme" ADD COLUMN "levelTerm" "LevelTerm" NOT NULL DEFAULT 'GRADE';

-- British curricula count in years.
UPDATE "Programme" p
SET "levelTerm" = 'YEAR'
FROM "Curriculum" c
WHERE p."curriculumId" = c."id" AND c."code" IN ('CAMBRIDGE', 'EDEXCEL');
