import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { auth } from "./auth";
import { db } from "@/db";
import { users } from "@/db/schema";
import type { Role } from "@/db/schema";

export type SessionUser = {
  id: string;
  email: string;
  role: Role;
  firstName: string;
  lastName: string;
};

export const ROLE_LABELS: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  INSTRUCTOR: "Instructor",
  STUDENT: "Student",
  MECHANIC: "Engineer",
};

/** Full visibility across the school's operations and records. */
export function isStaff(role: Role): boolean {
  return role === "OWNER" || role === "ADMIN";
}

/** May approve or deny booking requests. */
export function canApproveBookings(role: Role): boolean {
  return isStaff(role) || role === "INSTRUCTOR";
}

export function canManageMaintenance(role: Role): boolean {
  return isStaff(role) || role === "MECHANIC";
}

export function canManageBilling(role: Role): boolean {
  return isStaff(role);
}

export function canManageUsers(role: Role): boolean {
  return isStaff(role);
}

export function canManageSettings(role: Role): boolean {
  return role === "OWNER" || role === "ADMIN";
}

/**
 * Students see availability but never who else is flying. Instructors see the
 * whole schedule because they need to coordinate with it.
 */
export function canSeeOtherPeoplesNames(role: Role): boolean {
  return role !== "STUDENT";
}

/**
 * Resolves the signed-in user, verified against the database.
 *
 * The session is a JWT, so it keeps asserting whatever was true when it was
 * issued. Re-reading the row on each request means a deactivated account or a
 * changed role takes effect immediately rather than whenever the token
 * expires — and a token that outlived its user (a reseeded database, a deleted
 * account) sends the holder back to the login screen instead of failing a
 * foreign key at write time.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getUser();
  if (!user) redirect("/login");
  return user;
}

/** Requires one of `roles`, otherwise sends the user somewhere they may go. */
export async function requireRole(roles: Role[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/dashboard");
  return user;
}

export async function getUser(): Promise<SessionUser | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  const [record] = await db
    .select({
      id: users.id,
      email: users.email,
      role: users.role,
      firstName: users.firstName,
      lastName: users.lastName,
      active: users.active,
    })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1);

  if (!record || !record.active) return null;

  return {
    id: record.id,
    email: record.email,
    role: record.role,
    firstName: record.firstName,
    lastName: record.lastName,
  };
}
