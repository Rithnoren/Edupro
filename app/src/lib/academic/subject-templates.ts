/**
 * Editable starting lists of course names, applied only when the school asks. Check them against the
 * current programme guides. Programme descriptors are written by the school, not copied from guides.
 */
export type TemplateSubject = { name: string; levels?: string[]; kind?: "CORE_COURSE" };
export type TemplateGroup = { name: string; subjects: TemplateSubject[] };

const group = (name: string, ...subjects: TemplateSubject[]): TemplateGroup => ({ name, subjects });
const plain = (...names: string[]) => names.map((name) => ({ name }));
const at = (levels: string[], ...names: string[]) => names.map((name) => ({ name, levels }));
const core = (...names: string[]) => names.map((name) => ({ name, kind: "CORE_COURSE" as const }));

const HL_SL = ["SL", "HL"];
const TIERS = ["Core", "Extended"];
const AS_A = ["AS", "A Level"];

const cambridgeSchool = [
  group("Core subjects", ...plain("English", "Mathematics", "Science")),
  group(
    "Wider curriculum",
    ...plain("Global Perspectives", "Computing", "Art and Design", "Music", "Physical Education"),
  ),
];

const TEMPLATES: Record<string, TemplateGroup[]> = {
  "IB/PYP": [
    "Language",
    "Mathematics",
    "Science",
    "Social studies",
    "Arts",
    "Personal, social and physical education",
  ].map((name) => group(name, { name })),
  "IB/MYP": [
    group("Language and literature", ...plain("English language and literature")),
    group("Language acquisition", ...plain("English language acquisition", "French")),
    group("Individuals and societies", ...plain("Individuals and societies")),
    group("Sciences", ...plain("Sciences")),
    group("Mathematics", ...plain("Mathematics")),
    group("Arts", ...plain("Visual arts", "Music")),
    group("Physical and health education", ...plain("Physical and health education")),
    group("Design", ...plain("Design")),
  ],
  "IB/DP": [
    group(
      "Studies in language and literature",
      ...at(HL_SL, "English A: Literature", "English A: Language and literature"),
    ),
    group("Language acquisition", ...at(HL_SL, "English B", "French B"), ...at(["SL"], "French ab initio")),
    group("Individuals and societies", ...at(HL_SL, "History", "Economics", "Business management", "Psychology")),
    group("Sciences", ...at(HL_SL, "Biology", "Chemistry", "Physics", "Computer science")),
    group(
      "Mathematics",
      ...at(HL_SL, "Mathematics: analysis and approaches", "Mathematics: applications and interpretation"),
    ),
    group("The arts", ...at(HL_SL, "Visual arts", "Theatre")),
    group("Core", ...core("Theory of knowledge")),
  ],
  // The reflective project and service learning are not classes; DP courses are set up under the DP.
  "IB/CP": [group("Core", ...core("Personal and professional skills", "Language development"))],
  "CAMBRIDGE/PRIMARY": cambridgeSchool,
  "CAMBRIDGE/LOWER_SEC": cambridgeSchool,
  "CAMBRIDGE/IGCSE": [
    group("Languages", ...at(TIERS, "First Language English", "English as a Second Language"), ...plain("French")),
    group("Humanities and social sciences", ...plain("History", "Geography", "Economics", "Business Studies")),
    group("Sciences", ...at(TIERS, "Biology", "Chemistry", "Physics")),
    group("Mathematics", ...at(TIERS, "Mathematics")),
    group("Creative and professional", ...plain("Computer Science", "Art and Design")),
  ],
  "CAMBRIDGE/A_LEVEL": [
    group("Languages", ...at(AS_A, "English Language")),
    group("Humanities and social sciences", ...at(AS_A, "History", "Economics", "Business")),
    group("Sciences", ...at(AS_A, "Biology", "Chemistry", "Physics")),
    group("Mathematics", ...at(AS_A, "Mathematics", "Further Mathematics")),
    group("Creative and professional", ...at(AS_A, "Computer Science", "Art and Design")),
  ],
  "COLLEGE_BOARD/AP": [
    group("Capstone", ...plain("AP Seminar", "AP Research")),
    group("English", ...plain("AP English Language and Composition", "AP English Literature and Composition")),
    group(
      "History and social sciences",
      ...plain("AP World History: Modern", "AP United States History", "AP Psychology", "AP Macroeconomics"),
    ),
    group(
      "Mathematics and computer science",
      ...plain("AP Precalculus", "AP Calculus AB", "AP Calculus BC", "AP Statistics", "AP Computer Science A"),
    ),
    group("Sciences", ...plain("AP Biology", "AP Chemistry", "AP Physics 1", "AP Environmental Science")),
    group(
      "World languages and cultures",
      ...plain("AP Spanish Language and Culture", "AP French Language and Culture"),
    ),
    group("Arts", ...plain("AP Art History")),
  ],
};

export function subjectTemplate(curriculumCode: string, programmeCode: string): TemplateGroup[] | null {
  return TEMPLATES[`${curriculumCode}/${programmeCode}`] ?? null;
}
