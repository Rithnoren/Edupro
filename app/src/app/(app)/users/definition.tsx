/* eslint-disable @typescript-eslint/no-explicit-any */
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/db";
import { type Resource } from "@/shared/types";
import { Avatar, newUser } from "@/shared/helpers";
import { roleLabel } from "@/lib/auth/roles";

export const users: Resource = {
  key: "users", label: "Users", singular: "User", model: "user",
  include: { campus: true },
  sorts: [{ key: "name", label: "Name", orderBy: { name: "asc" } }, { key: "role", label: "Role", orderBy: { role: "asc" } }],
  search: [["name"], ["email"]],
  columns: [
    { label: "Name", cell: (r) => (<div className="flex items-center gap-3"><Avatar name={r.name} /><div className="flex flex-col"><span className="font-semibold">{r.name}</span><span className="text-xs text-gray-500">{r.email}</span></div></div>) },
    { label: "Role", cell: (r) => roleLabel(r.role) },
    { label: "Campus", cell: (r) => r.role === "SUPER_ADMIN" ? "All campuses" : r.campus?.name ?? "No campus", className: "hidden md:table-cell" },
    { label: "Status", cell: (r) => (r.active ? "Active" : "Disabled"), className: "hidden md:table-cell" },
  ],
  fields: [
    { name: "name", label: "Full name", type: "text", required: true, half: true },
    { name: "email", label: "Email", type: "email", required: true, half: true },
    { name: "password", label: "Password", type: "password", min: 8, half: true, hint: "Min 8 characters. Leave blank when editing to keep the current one." },
    {
      name: "role", label: "Role", type: "select", required: true, half: true,
      options: (ctx) => [
        ...(ctx.role === "SUPER_ADMIN" ? [
          { value: "SUPER_ADMIN", label: "Global admin" },
          { value: "CAMPUS_ADMIN", label: "Branch admin" },
        ] : []),
        { value: "STAFF", label: "Staff" },
      ],
      hint: "Only global admins manage admin roles. Teachers, students and parents are created from their own pages.",
    },
    { name: "active", label: "Active", type: "checkbox", half: true },
  ],
  initial: (r) => ({ name: r.name, email: r.email, role: r.role, active: r.active }),
  async create(ctx, v, campusId) {
    const roles = ctx.role === "SUPER_ADMIN" ? ["SUPER_ADMIN", "CAMPUS_ADMIN", "STAFF"] : ["STAFF"];
    if (!roles.includes(v.role)) throw new Error("Not allowed");
    const u = await newUser(ctx, v, v.role, v.role === "SUPER_ADMIN" ? null : campusId);
    if (v.active === false) await prisma.user.update({ where: { id: u.id }, data: { active: false } });
  },
  async update(ctx, row, v) {
    const profileRole = ["TEACHER", "STUDENT", "PARENT"].includes(row.role);
    if (ctx.role !== "SUPER_ADMIN" && (["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(row.role) || v.role !== "STAFF")) throw new Error("Not allowed");
    if (row.id === ctx.uid && v.active === false) throw new Error("You cannot disable your own account.");
    if (!profileRole && !["SUPER_ADMIN", "CAMPUS_ADMIN", "STAFF"].includes(v.role)) throw new Error("Not allowed");
    if (row.id === ctx.uid && v.role !== row.role) throw new Error("You cannot change your own role.");
    if (!profileRole && v.role !== "SUPER_ADMIN" && !row.campusId) throw new Error("You cannot change this account to a branch role without a home campus. Create a branch account instead.");
    if (v.active && await prisma.student.findFirst({ where: { userId: row.id, archivedAt: { not: null } }, select: { id: true } })) {
      throw new Error("You cannot enable an archived student's login. Restore the student first.");
    }
    const data: any = { name: v.name, email: String(v.email).toLowerCase(), active: !!v.active };
    if (!profileRole) data.role = v.role;
    if (v.password) data.passwordHash = await bcrypt.hash(v.password, 10);
    await prisma.user.update({ where: { id: row.id }, data });
  },
  async remove(ctx, row) {
    if (row.id === ctx.uid) throw new Error("You cannot delete your own account.");
    if (["SUPER_ADMIN", "CAMPUS_ADMIN"].includes(row.role) && ctx.role !== "SUPER_ADMIN") throw new Error("Not allowed");
    if (await prisma.student.findUnique({ where: { userId: row.id }, select: { id: true } })) {
      throw new Error("You cannot delete a student account. Archive the student instead.");
    }
    await prisma.user.delete({ where: { id: row.id } });
  },
};
