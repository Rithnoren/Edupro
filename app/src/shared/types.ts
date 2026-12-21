/* eslint-disable @typescript-eslint/no-explicit-any */
import type { ReactNode } from "react";
import { prisma } from "@/lib/db";
import type { Ctx } from "@/lib/auth/context";

export type Opt = { value: string; label: string };
export type FieldType =
  | "text" | "email" | "password" | "textarea" | "number" | "date" | "datetime" | "time"
  | "select" | "multiselect" | "checkbox";

export type RefKey =
  | "classes" | "lessons" | "students" | "exams" | "assignments" | "teachers" | "subjects"
  | "grades" | "programmes" | "parents";

export type Field = {
  name: string;
  label: string;
  type: FieldType;
  required?: boolean;
  min?: number;
  ref?: RefKey;
  options?: (ctx: Ctx, currentValue?: string) => Promise<Opt[]> | Opt[];
  hint?: string;
  half?: boolean;
};

export type Col = { label: string; cell: (row: any) => ReactNode; className?: string };

export type Resource = {
  key: string;
  label: string;
  singular: string;
  model: string;
  include?: any;
  sorts: { key: string; label: string; orderBy: any }[];
  search: string[][];
  columns: Col[];
  fields: Field[];
  // When set, the new record's campus is taken from this referenced field
  campusFrom?: string;
  href?: (row: any) => string;
  initial: (row: any) => Record<string, any>;
  create: (ctx: Ctx, v: Record<string, any>, campusId: string) => Promise<void>;
  update: (ctx: Ctx, row: any, v: Record<string, any>) => Promise<void>;
  remove: (ctx: Ctx, row: any) => Promise<void>;
  validate?: (ctx: Ctx, v: Record<string, any>, campusId: string, row?: any) => Promise<string | null>;
};

export const REF_MODEL: Record<RefKey, string> = {
  classes: "class", lessons: "lesson", students: "student", exams: "exam", assignments: "assignment",
  teachers: "teacher", subjects: "subject", grades: "grade", programmes: "programme", parents: "parent",
};

export const db = (model: string) => (prisma as any)[model];
