/**
 * Editable starting rules, applied only when the school asks. The numbers are starting values, not an
 * awarding body's official boundaries. Check them against the current programme guides.
 */
import { gradingRules, type GradingRules } from "./grading-scheme";

type Boundary = { minPercent: number; grade: string; points: number | null; descriptor: string | null };
type Input = Parameters<typeof gradingRules.parse>[0];

const bands = (rows: [number, string][]) => rows.map(([min, grade]) => ({ min, grade }));
const labels = (...grades: string[]) => grades.map((grade) => ({ grade }));

const percent = (name: string, rows: [number, string][], boundaries: Boundary[] = []) => ({
  name,
  basis: "PERCENT" as const,
  // The school's own boundaries, when it has them, replace the starting values.
  bands: boundaries.length
    ? [...boundaries]
        .sort((a, b) => a.minPercent - b.minPercent)
        .map(({ minPercent, grade, points, descriptor }) => ({ min: minPercent, grade, points, descriptor }))
    : bands(rows),
});

const descriptors = (boundaries: Boundary[]): Input => ({
  method: "DESCRIPTORS",
  scales: [
    {
      name: "Descriptors",
      basis: "JUDGEMENT",
      bands: boundaries.length
        ? [...boundaries]
            .sort((a, b) => a.minPercent - b.minPercent)
            .map(({ grade, points, descriptor }) => ({ grade, points, descriptor }))
        : labels("Beginning", "Developing", "Meeting", "Exceeding"),
    },
  ],
});

const categories = [
  { key: "summative", name: "Summative", weight: 70, counts: true },
  { key: "exams", name: "Exams", weight: 30, counts: true },
  { key: "formative", name: "Formative", weight: 0, counts: false },
  { key: "homework", name: "Homework", weight: 0, counts: false },
];

const coreCourse = {
  name: "Core course",
  appliesTo: "CORE_COURSE" as const,
  basis: "JUDGEMENT" as const,
  bands: labels("A", "B", "C", "D", "E"),
};

const cambridge: [number, string][] = [
  [0, "U"],
  [40, "E"],
  [50, "D"],
  [60, "C"],
  [70, "B"],
  [80, "A"],
  [90, "A*"],
];

const TEMPLATES: Record<string, (boundaries: Boundary[]) => Input> = {
  "EARLY_YEARS/EARLY_YEARS": descriptors,
  "EARLY_YEARS/EYIC": descriptors,
  "IB/PYP": descriptors,
  "IB/MYP": () => ({
    method: "CRITERIA",
    criteria: ["A", "B", "C", "D"].map((code) => ({ code, name: `Criterion ${code}`, max: 8 })),
    scales: [
      {
        name: "MYP 1 to 7",
        basis: "CRITERIA_TOTAL",
        bands: bands([
          [0, "N"],
          [1, "1"],
          [6, "2"],
          [10, "3"],
          [15, "4"],
          [19, "5"],
          [24, "6"],
          [28, "7"],
        ]),
      },
    ],
  }),
  "IB/DP": (boundaries) => ({
    method: "WEIGHTED",
    categories,
    scales: [
      percent(
        "School grade 1 to 7",
        [
          [0, "1"],
          [20, "2"],
          [30, "3"],
          [40, "4"],
          [50, "5"],
          [65, "6"],
          [80, "7"],
        ],
        boundaries,
      ),
      coreCourse,
    ],
  }),
  // CP's own courses are completed; its DP courses are graded under the DP.
  "IB/CP": () => ({ method: "COMPLETION" }),
  "CAMBRIDGE/PRIMARY": (boundaries) => ({
    method: "POINTS",
    scales: [percent("Primary", cambridge, boundaries)],
  }),
  "CAMBRIDGE/LOWER_SEC": (boundaries) => ({
    method: "POINTS",
    scales: [percent("Lower Secondary", cambridge, boundaries)],
  }),
  "CAMBRIDGE/IGCSE": (boundaries) => ({
    method: "WEIGHTED",
    categories,
    scales: [
      percent("IGCSE", [[0, "U"], [20, "G"], [30, "F"], ...cambridge.slice(1)], boundaries),
      // Core tier candidates cannot be awarded above C.
      { ...percent("IGCSE Core", [[0, "U"], [20, "G"], [30, "F"], ...cambridge.slice(1, 4)]), level: "Core" },
    ],
  }),
  "CAMBRIDGE/A_LEVEL": (boundaries) => ({
    method: "WEIGHTED",
    categories,
    scales: [
      percent("A Level", cambridge, boundaries),
      {
        ...percent("AS Level", [
          [0, "u"],
          [40, "e"],
          [50, "d"],
          [60, "c"],
          [70, "b"],
          [80, "a"],
        ]),
        level: "AS",
      },
    ],
  }),
  "COLLEGE_BOARD/AP": (boundaries) => ({
    method: "WEIGHTED",
    categories,
    scales: [
      percent(
        "School grade 1 to 5",
        [
          [0, "1"],
          [40, "2"],
          [55, "3"],
          [70, "4"],
          [85, "5"],
        ],
        boundaries,
      ),
    ],
  }),
};

export const hasGradingTemplate = (curriculumCode: string, programmeCode: string) =>
  `${curriculumCode}/${programmeCode}` in TEMPLATES;

export function gradingTemplate(
  curriculumCode: string,
  programmeCode: string,
  boundaries: Boundary[],
): GradingRules | null {
  const template = TEMPLATES[`${curriculumCode}/${programmeCode}`];
  return template ? gradingRules.parse(template(boundaries)) : null;
}
