import type { LevelTerm } from "@prisma/client";
import { EARLY_YEARS } from "./early-years-grades";

export const defaultLevelName = (level: number) =>
  EARLY_YEARS.find((group) => group.level === level)?.name ?? `Grade ${level}`;

const word = (term: LevelTerm) => (term === "YEAR" ? "Year" : "Grade");

/** How a programme shows a level: "Year 7" or "Grade 7", unless the school has given the level its own name. */
export function levelLabel(term: LevelTerm, level: number, name: string = defaultLevelName(level)) {
  return level > 0 && name === `Grade ${level}` ? `${word(term)} ${level}` : name;
}

export function rangeLabel(
  term: LevelTerm,
  from: number,
  to: number,
  nameOf: (level: number) => string | undefined = () => undefined,
) {
  const label = (level: number) => levelLabel(term, level, nameOf(level));
  if (from <= 0) return `${label(from)} – ${label(to)}`;
  return from === to ? label(from) : `${word(term)}s ${from}–${to}`;
}
