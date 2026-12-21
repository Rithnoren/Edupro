import type { Resource } from "./types";
import { teachers } from "@/app/(app)/teachers/definition";
import { students } from "@/app/(app)/students/definition";
import { parents } from "@/app/(app)/parents/definition";
import { users } from "@/app/(app)/users/definition";
import { subjects } from "@/app/(app)/subjects/definition";
import { classes } from "@/app/(app)/classes/definition";
import { lessons } from "@/app/(app)/lessons/definition";
import { exams } from "@/app/(app)/exams/definition";
import { assignments } from "@/app/(app)/assignments/definition";
import { results } from "@/app/(app)/results/definition";
import { attendance } from "@/app/(app)/attendance/definition";
import { events } from "@/app/(app)/events/definition";
import { announcements } from "@/app/(app)/announcements/definition";

export const RESOURCES: Record<string, Resource> = {
  teachers, students, parents, users, subjects, classes, lessons, exams, assignments, results, attendance, events, announcements,
};
