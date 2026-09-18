import { requireUser } from "@/lib/rbac";
import {
  getAircraft,
  getDaySchedule,
  getInstructors,
  getSettings,
  getStudents,
  redactBookingsForStudent,
} from "@/lib/queries";
import { isoDateInZone, toZoned } from "@/lib/time";
import { ScheduleClient } from "./schedule-client";

export const metadata = { title: "Schedule" };
export const dynamic = "force-dynamic";

export default async function SchedulePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireUser();
  const params = await searchParams;
  const settings = await getSettings();

  const todayISO = isoDateInZone(new Date(), settings.timezone);
  const raw = typeof params.date === "string" ? params.date : todayISO;
  const date = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : todayISO;

  const isStudent = user.role === "STUDENT";

  const [aircraft, instructors, students, schedule] = await Promise.all([
    getAircraft(),
    getInstructors(),
    // The roster is only needed to assign a booking to someone else, which a
    // student can never do — so it never goes over the wire to one.
    isStudent ? Promise.resolve([]) : getStudents(),
    getDaySchedule(date, settings),
  ]);

  const bookings = isStudent
    ? redactBookingsForStudent(schedule.bookings, user.id)
    : schedule.bookings;

  // When arriving from a slot search, highlight the slot on the timeline.
  const highlight =
    typeof params.highlightAircraft === "string" &&
    typeof params.highlightStart === "string"
      ? {
          aircraftId: params.highlightAircraft,
          startMinute: Number(params.highlightStart),
          endMinute: Number(params.highlightEnd ?? params.highlightStart),
        }
      : null;

  const nowMinute =
    date === todayISO ? toZoned(new Date(), settings.timezone).minutes : null;

  return (
    <ScheduleClient
      date={date}
      todayISO={todayISO}
      aircraft={aircraft}
      bookings={bookings}
      blocks={schedule.blocks}
      instructors={instructors.map((i) => ({
        id: i.id,
        name: `${i.firstName} ${i.lastName}`,
        hint: i.instructorRatings ?? undefined,
      }))}
      students={students.map((s) => ({
        id: s.id,
        name: `${s.firstName} ${s.lastName}`,
      }))}
      settings={{
        timezone: settings.timezone,
        dayStartMinute: settings.dayStartMinute,
        dayEndMinute: settings.dayEndMinute,
        granularity: settings.slotGranularity,
        weekdaySessionMinutes: settings.weekdaySessionMinutes,
        weekendSessionMinutes: settings.weekendSessionMinutes,
        requireBookingApproval: settings.requireBookingApproval,
      }}
      role={user.role}
      currentUserId={user.id}
      nowMinute={nowMinute}
      highlight={highlight}
    />
  );
}
