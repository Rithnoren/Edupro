const bands = (rows: [number, string, number | null, string?][]) =>
  rows.map(([minPercent, grade, points, descriptor]) => ({ minPercent, grade, points, descriptor: descriptor ?? null }));

export const CURRICULA = [
  {
    code: "EARLY_YEARS", name: "Early Years",
    programmes: [
      { code: "EARLY_YEARS", name: "Early Years Programme", gradeFrom: -2, gradeTo: 0, boundaries: bands([[0, "Beginning", 1], [40, "Developing", 2], [65, "Meeting", 3], [85, "Exceeding", 4]]) },
      { code: "EYIC", name: "Early Years International Curriculum", gradeFrom: -2, gradeTo: 0, boundaries: bands([[0, "Beginning", 1], [40, "Developing", 2], [65, "Meeting", 3], [85, "Exceeding", 4]]) },
    ],
  },
  {
    code: "IB", name: "International Baccalaureate",
    programmes: [
      { code: "PYP", name: "Primary Years Programme", gradeFrom: 1, gradeTo: 5, boundaries: bands([[0, "Beginning", 1], [40, "Developing", 2], [65, "Meeting", 3], [85, "Exceeding", 4]]) },
      { code: "MYP", name: "Middle Years Programme", gradeFrom: 6, gradeTo: 10, boundaries: bands([[0, "1", 1], [12, "2", 2], [24, "3", 3], [36, "4", 4], [52, "5", 5], [68, "6", 6], [82, "7", 7]]) },
      { code: "DP", name: "Diploma Programme", gradeFrom: 11, gradeTo: 12, boundaries: bands([[0, "1", 1], [20, "2", 2], [30, "3", 3], [40, "4", 4], [50, "5", 5], [65, "6", 6], [80, "7", 7]]) },
    ],
  },
  {
    code: "CAMBRIDGE", name: "Cambridge International",
    programmes: [
      { code: "PRIMARY", name: "Cambridge Primary", gradeFrom: 1, gradeTo: 6, boundaries: bands([[0, "0", 0], [15, "1", 1], [30, "2", 2], [45, "3", 3], [60, "4", 4], [75, "5", 5], [90, "6", 6]]) },
      { code: "LOWER_SEC", name: "Cambridge Lower Secondary", gradeFrom: 7, gradeTo: 9, boundaries: bands([[0, "0", 0], [15, "1", 1], [30, "2", 2], [45, "3", 3], [60, "4", 4], [75, "5", 5], [90, "6", 6]]) },
      { code: "IGCSE", name: "Cambridge IGCSE", gradeFrom: 10, gradeTo: 11, boundaries: bands([[0, "U", 0], [20, "G", 1], [30, "F", 2], [40, "E", 3], [50, "D", 4], [60, "C", 5], [70, "B", 6], [80, "A", 7], [90, "A*", 8]]) },
      { code: "A_LEVEL", name: "Cambridge International A Level", gradeFrom: 12, gradeTo: 12, boundaries: bands([[0, "U", 0], [40, "E", 1], [50, "D", 2], [60, "C", 3], [70, "B", 4], [80, "A", 5], [90, "A*", 6]]) },
    ],
  },
];

