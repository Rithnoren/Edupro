import type { Access, Scope } from "@/lib/auth/roles";
import * as announcements from "@/app/(app)/announcements/access";
import * as assignments from "@/app/(app)/assignments/access";
import * as attendance from "@/app/(app)/attendance/access";
import * as classes from "@/app/(app)/classes/access";
import * as events from "@/app/(app)/events/access";
import * as exams from "@/app/(app)/exams/access";
import * as lessons from "@/app/(app)/lessons/access";
import * as parents from "@/app/(app)/parents/access";
import * as results from "@/app/(app)/results/access";
import * as students from "@/app/(app)/students/access";
import * as subjects from "@/app/(app)/subjects/access";
import * as teachers from "@/app/(app)/teachers/access";
import * as users from "@/app/(app)/users/access";

// One entry per resource. Add a new resource's access file here.
export const ACCESS: Record<string, { access: Access; scope?: Scope }> = {
  announcements, assignments, attendance, classes, events, exams, lessons, parents, results, students, subjects, teachers, users,
};
