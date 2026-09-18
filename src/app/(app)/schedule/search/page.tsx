import { requireUser } from "@/lib/rbac";
import { getAircraft, getInstructors, getSettings, getStudents } from "@/lib/queries";
import { addDaysISO, isoDateInZone } from "@/lib/time";
import { SlotFinder } from "./slot-finder";

export const metadata = { title: "Find a slot" };
export const dynamic = "force-dynamic";

export default async function SearchPage() {
  const user = await requireUser();
  const settings = await getSettings();

  const [aircraft, instructors, students] = await Promise.all([
    getAircraft(),
    getInstructors(),
    // Students book only for themselves; they never receive the roster.
    user.role === "STUDENT" ? Promise.resolve([]) : getStudents(),
  ]);

  const todayISO = isoDateInZone(new Date(), settings.timezone);

  // Distinct type codes, so a student can ask for "any PA-28" rather than a
  // specific tail. Several marks can share a code — a Warrior and an Archer are
  // both PA28 — so the option is labelled by the code and lists what it covers.
  const byTypeCode = new Map<string, typeof aircraft>();
  for (const a of aircraft) {
    byTypeCode.set(a.typeCode, [...(byTypeCode.get(a.typeCode) ?? []), a]);
  }
  const types = [...byTypeCode.entries()].map(([code, members]) => ({
    code,
    label: code,
    hint: `${members.map((m) => m.tailNumber).join(", ")} · ${
      members.length
    } aircraft`,
  }));

  return (
    <SlotFinder
      aircraft={aircraft.map((a) => ({
        id: a.id,
        tailNumber: a.tailNumber,
        type: a.type,
        typeCode: a.typeCode,
        status: a.status,
      }))}
      types={types}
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
      todayISO={todayISO}
      defaultTo={addDaysISO(todayISO, 90)}
    />
  );
}
