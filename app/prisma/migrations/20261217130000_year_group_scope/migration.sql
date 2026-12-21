-- CreateTable
CREATE TABLE "ProgrammeGrade" (
    "programmeId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,

    CONSTRAINT "ProgrammeGrade_pkey" PRIMARY KEY ("programmeId","gradeId")
);

-- CreateTable
CREATE TABLE "SectionGrade" (
    "sectionId" TEXT NOT NULL,
    "campusId" TEXT NOT NULL,
    "gradeId" TEXT NOT NULL,

    CONSTRAINT "SectionGrade_pkey" PRIMARY KEY ("sectionId","gradeId")
);

-- CreateIndex
CREATE INDEX "ProgrammeGrade_gradeId_idx" ON "ProgrammeGrade"("gradeId");

-- CreateIndex
CREATE INDEX "SectionGrade_gradeId_idx" ON "SectionGrade"("gradeId");

-- CreateIndex
CREATE UNIQUE INDEX "SubjectSection_id_campusId_key" ON "SubjectSection"("id", "campusId");

-- AddForeignKey
ALTER TABLE "ProgrammeGrade" ADD CONSTRAINT "ProgrammeGrade_programmeId_fkey" FOREIGN KEY ("programmeId") REFERENCES "Programme"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeGrade" ADD CONSTRAINT "ProgrammeGrade_gradeId_campusId_fkey" FOREIGN KEY ("gradeId", "campusId") REFERENCES "Grade"("id", "campusId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SectionGrade" ADD CONSTRAINT "SectionGrade_sectionId_campusId_fkey" FOREIGN KEY ("sectionId", "campusId") REFERENCES "SubjectSection"("id", "campusId") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- AddForeignKey
ALTER TABLE "SectionGrade" ADD CONSTRAINT "SectionGrade_gradeId_campusId_fkey" FOREIGN KEY ("gradeId", "campusId") REFERENCES "Grade"("id", "campusId") ON DELETE RESTRICT ON UPDATE RESTRICT;
