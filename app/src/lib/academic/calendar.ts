type CurrentYear = { id: string; current: boolean; programmeId: string | null };

export function canManageCalendar(role: string): boolean {
  return role === "SUPER_ADMIN";
}

/** The programme's current year takes precedence over the school-wide current year. */
export function resolveCurrentYear<T extends CurrentYear>(years: T[], programmeId: string | null): T | undefined {
  return years.find((year) => year.current && programmeId !== null && year.programmeId === programmeId)
    ?? years.find((year) => year.current && year.programmeId === null);
}
