import { redirect } from "next/navigation";
import { and, asc, gte, inArray } from "drizzle-orm";
import { db } from "@/db";
import * as t from "@/db/schema";
import { requireUser, isStaff } from "@/lib/rbac";
import { getInstructors, getSettings } from "@/lib/queries";
import { isoDateInZone } from "@/lib/time";
import { PageHeader } from "@/components/app-shell";
import { InstructorsClient } from "./instructors-client";

export const metadata = { title: "Instructors" };
export const dynamic = "force-dynamic";

export default async function InstructorsPage() {
  const user = await requireUser();
  if (user.role === "STUDENT" || user.role === "MECHANIC") {
    redirect("/dashboard");
  }

  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);
  const instructors = await getInstructors();
  const ids = instructors.map((i) => i.id);

  const [availability, unavailability, bookings] = await Promise.all([
    ids.length
      ? db
          .select()
          .from(t.instructorAvailability)
          .where(inArray(t.instructorAvailability.instructorId, ids))
      : Promise.resolve([]),
    ids.length
      ? db
          .select()
          .from(t.instructorUnavailability)
          .where(
            and(
              inArray(t.instructorUnavailability.instructorId, ids),
              gte(t.instructorUnavailability.endTime, new Date()),
            ),
          )
          .orderBy(asc(t.instructorUnavailability.startTime))
      : Promise.resolve([]),
    ids.length
      ? db
          .select({
            instructorId: t.bookings.instructorId,
            status: t.bookings.status,
            flightMinutes: t.bookings.flightMinutes,
            startTime: t.bookings.startTime,
          })
          .from(t.bookings)
          .where(inArray(t.bookings.instructorId, ids))
      : Promise.resolve([]),
  ]);

  // Instructors manage only their own diary; staff see everyone.
  const visible = isStaff(user.role)
    ? instructors
    : instructors.filter((i) => i.id === user.id);

  const rows = visible.map((instructor) => {
    const own = bookings.filter((b) => b.instructorId === instructor.id);
    const flown = own
      .filter((b) => b.status === "COMPLETED")
      .reduce((s, b) => s + b.flightMinutes, 0);
    const upcoming = own.filter(
      (b) =>
        (b.status === "CONFIRMED" || b.status === "REQUESTED") &&
        b.startTime.getTime() > Date.now(),
    ).length;

    const windows = availability
      .filter((a) => a.instructorId === instructor.id)
      .map((a) => ({
        dayOfWeek: a.dayOfWeek,
        startMinute: a.startMinute,
        endMinute: a.endMinute,
      }));

    const weeklyMinutes = windows.reduce(
      (s, w) => s + (w.endMinute - w.startMinute),
      0,
    );

    return {
      id: instructor.id,
      name: `${instructor.firstName} ${instructor.lastName}`,
      email: instructor.email,
      phone: instructor.phone,
      ratings: instructor.instructorRatings,
      notes: instructor.notes,
      windows,
      weeklyHours: weeklyMinutes / 60,
      hoursFlown: flown / 60,
      upcoming,
      blocks: unavailability
        .filter((u) => u.instructorId === instructor.id)
        .map((u) => ({
          id: u.id,
          kind: u.kind,
          reason: u.reason,
          startISO: isoDateInZone(u.startTime, settings.timezone),
          endISO: isoDateInZone(u.endTime, settings.timezone),
        })),
    };
  });

  return (
    <div>
      <PageHeader
        title={isStaff(user.role) ? "Instructors" : "My availability"}
        description={
          isStaff(user.role)
            ? `${rows.length} instructor${rows.length === 1 ? "" : "s"} · recurring patterns and time off`
            : "Set the hours you're available to instruct, and block out time off."
        }
      />

      <div className="p-4 sm:p-6">
        <InstructorsClient
          instructors={rows}
          canEditAll={isStaff(user.role)}
          currentUserId={user.id}
          todayISO={todayISO}
          timezone={settings.timezone}
        />
      </div>
    </div>
  );
}
