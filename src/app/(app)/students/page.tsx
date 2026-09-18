import { redirect } from "next/navigation";
import { inArray } from "drizzle-orm";
import { AlertTriangle, Users } from "lucide-react";
import { db } from "@/db";
import * as t from "@/db/schema";
import { requireUser } from "@/lib/rbac";
import { getSettings, getStudents } from "@/lib/queries";
import { addDaysISO, isoDateInZone } from "@/lib/time";
import { num } from "@/lib/utils";
import { PageHeader } from "@/components/app-shell";
import { Card, EmptyState, Stat } from "@/components/ui/primitives";
import { StudentDirectory } from "./directory";

export const metadata = { title: "Students" };
export const dynamic = "force-dynamic";

export default async function StudentsPage() {
  const user = await requireUser();
  if (user.role === "STUDENT") redirect(`/students/${user.id}`);
  if (user.role === "MECHANIC") redirect("/dashboard");

  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);
  const students = await getStudents();

  const studentIds = students.map((s) => s.id);

  const [bookings, progress, invoices] = await Promise.all([
    studentIds.length
      ? db
          .select({
            studentId: t.bookings.studentId,
            status: t.bookings.status,
            flightMinutes: t.bookings.flightMinutes,
            instructorId: t.bookings.instructorId,
            flightType: t.bookings.flightType,
            startTime: t.bookings.startTime,
          })
          .from(t.bookings)
          .where(inArray(t.bookings.studentId, studentIds))
      : Promise.resolve([]),
    studentIds.length
      ? db
          .select({
            studentId: t.studentProgress.studentId,
            completed: t.studentProgress.completed,
          })
          .from(t.studentProgress)
          .where(inArray(t.studentProgress.studentId, studentIds))
      : Promise.resolve([]),
    studentIds.length
      ? db
          .select()
          .from(t.invoices)
          .where(inArray(t.invoices.studentId, studentIds))
      : Promise.resolve([]),
  ]);

  const rows = students.map((student) => {
    const own = bookings.filter((b) => b.studentId === student.id);
    const completed = own.filter((b) => b.status === "COMPLETED");
    const totalMinutes = completed.reduce((s, b) => s + b.flightMinutes, 0);
    const soloMinutes = completed
      .filter((b) => b.flightType === "SOLO" || !b.instructorId)
      .reduce((s, b) => s + b.flightMinutes, 0);
    const upcoming = own.filter(
      (b) =>
        (b.status === "CONFIRMED" || b.status === "REQUESTED") &&
        b.startTime.getTime() > Date.now(),
    ).length;

    const ownProgress = progress.filter((p) => p.studentId === student.id);
    const done = ownProgress.filter((p) => p.completed).length;

    const owed = invoices
      .filter(
        (i) =>
          i.studentId === student.id &&
          (i.status === "SENT" || i.status === "OVERDUE"),
      )
      .reduce((s, i) => s + num(i.amount), 0);

    const medicalExpiringSoon =
      student.medicalExpiry !== null &&
      student.medicalExpiry <= addDaysISO(todayISO, 60);

    return {
      id: student.id,
      name: `${student.firstName} ${student.lastName}`,
      email: student.email,
      phone: student.phone,
      licenceType: student.licenceType,
      soloCleared: student.soloCleared,
      medicalExpiry: student.medicalExpiry,
      medicalExpiringSoon,
      totalHours: totalMinutes / 60,
      soloHours: soloMinutes / 60,
      lessons: completed.length,
      upcoming,
      progressDone: done,
      progressTotal: ownProgress.length,
      owed,
    };
  });

  const totalHours = rows.reduce((s, r) => s + r.totalHours, 0);
  const flagged = rows.filter((r) => r.medicalExpiringSoon || r.owed > 0);

  return (
    <div>
      <PageHeader
        title="Students"
        description={`${rows.length} on the books · ${totalHours.toFixed(1)} hours flown between them`}
      />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat label="Students" value={rows.length} icon={Users} />
          <Stat
            label="Solo cleared"
            value={rows.filter((r) => r.soloCleared).length}
            hint="Signed off for solo flight"
          />
          <Stat
            label="Hours flown"
            value={totalHours.toFixed(1)}
            hint="Across all students"
          />
          <Stat
            label="Needs attention"
            value={flagged.length}
            hint="Medical or balance"
            tone={flagged.length > 0 ? "warning" : "success"}
            icon={AlertTriangle}
          />
        </div>

        {rows.length === 0 ? (
          <Card>
            <EmptyState
              icon={Users}
              title="No students yet"
              description="Students appear here once they're added to the school."
            />
          </Card>
        ) : (
          <StudentDirectory
            students={rows}
            currency={settings.currency}
            todayISO={todayISO}
          />
        )}
      </div>
    </div>
  );
}
