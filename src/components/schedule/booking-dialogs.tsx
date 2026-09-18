"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  Check,
  Clock,
  Loader2,
  Plane,
  Trash2,
  User,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Input,
  Label,
  Separator,
  Textarea,
} from "@/components/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDuration, formatMinutes, formatISODate } from "@/lib/time";
import {
  approveBooking,
  cancelBooking,
  completeBooking,
  createBooking,
  denyBooking,
} from "@/app/actions/bookings";
import type { TimelineBooking } from "@/lib/queries";
import type { AircraftStatus, Role } from "@/db/schema";

export type PersonOption = { id: string; name: string; hint?: string };

/** The subset of an aircraft the booking form needs. */
export type AircraftOption = {
  id: string;
  tailNumber: string;
  type: string;
  status: AircraftStatus;
};

/* -------------------------------------------------------------------------- */
/*                             Booking detail sheet                           */
/* -------------------------------------------------------------------------- */

export function BookingDetailDialog({
  booking,
  open,
  onOpenChange,
  role,
  currentUserId,
  date,
}: {
  booking: TimelineBooking | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: Role;
  currentUserId: string;
  date: string;
}) {
  const router = useRouter();
  const [pending, setPending] = React.useState<string | null>(null);
  const [hobbsStart, setHobbsStart] = React.useState("");
  const [hobbsEnd, setHobbsEnd] = React.useState("");
  const [showComplete, setShowComplete] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setShowComplete(false);
      setHobbsStart("");
      setHobbsEnd("");
    }
  }, [open]);

  if (!booking) return null;

  const isOwn =
    booking.studentId === currentUserId ||
    booking.instructorId === currentUserId;
  const anonymise = role === "STUDENT" && !isOwn;
  const canDecide = role !== "STUDENT" && role !== "MECHANIC";
  const canCancel =
    canDecide || (isOwn && booking.status !== "COMPLETED");

  const run = async (
    key: string,
    fn: () => Promise<{ ok: boolean; message: string; conflicts?: string[] }>,
  ) => {
    setPending(key);
    try {
      const result = await fn();
      if (result.ok) {
        toast.success(result.message);
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(result.message, {
          description: result.conflicts?.join(" "),
        });
      }
    } finally {
      setPending(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            {anonymise ? "Slot booked" : (booking.lessonName ?? "Booking")}
          </DialogTitle>
          <DialogDescription>
            {formatISODate(date)} · {formatMinutes(booking.startMinute)}–
            {formatMinutes(booking.endMinute)}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant={
                booking.status === "CONFIRMED"
                  ? "accent"
                  : booking.status === "REQUESTED"
                    ? "warning"
                    : booking.status === "COMPLETED"
                      ? "success"
                      : "default"
              }
            >
              {booking.status.charAt(0) + booking.status.slice(1).toLowerCase()}
            </Badge>
            <Badge variant="outline">{booking.flightType}</Badge>
          </div>

          {anonymise ? (
            <p className="text-sm text-[var(--muted-foreground)]">
              This slot is taken. Booking details are only visible to the people
              on the flight and to school staff.
            </p>
          ) : (
            <dl className="space-y-2.5 text-sm">
              <Row icon={Plane} label="Aircraft">
                {booking.tailNumber}
              </Row>
              <Row icon={User} label="Student">
                {booking.studentName ?? "—"}
              </Row>
              <Row icon={User} label="Instructor">
                {booking.instructorName ??
                  (booking.flightType === "SOLO" ? "Solo flight" : "—")}
              </Row>
              <Row icon={Clock} label="Session">
                {formatDuration(booking.endMinute - booking.startMinute)}{" "}
                <span className="text-[var(--muted-foreground)]">
                  ({formatDuration(booking.flightMinutes)} airborne)
                </span>
              </Row>
              {booking.notes ? (
                <div className="rounded-md bg-[var(--surface)] p-2.5 text-xs text-[var(--muted-foreground)]">
                  {booking.notes}
                </div>
              ) : null}
            </dl>
          )}

          {showComplete ? (
            <>
              <Separator />
              <div className="space-y-3">
                <p className="text-xs font-medium">Close out this flight</p>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="hobbs-start">Hobbs start</Label>
                    <Input
                      id="hobbs-start"
                      type="number"
                      step="0.1"
                      inputMode="decimal"
                      value={hobbsStart}
                      onChange={(e) => setHobbsStart(e.target.value)}
                      placeholder="3421.4"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="hobbs-end">Hobbs end</Label>
                    <Input
                      id="hobbs-end"
                      type="number"
                      step="0.1"
                      inputMode="decimal"
                      value={hobbsEnd}
                      onChange={(e) => setHobbsEnd(e.target.value)}
                      placeholder="3422.5"
                    />
                  </div>
                </div>
                <p className="text-2xs text-[var(--muted-foreground)]">
                  The Hobbs reading sets the billable time and advances the
                  airframe hours used for maintenance forecasting.
                </p>
              </div>
            </>
          ) : null}
        </DialogBody>

        {canDecide || canCancel ? (
          <DialogFooter>
            {booking.status === "REQUESTED" && canDecide ? (
              <>
                <Button
                  variant="outline"
                  disabled={pending !== null}
                  onClick={() =>
                    run("deny", () => denyBooking(booking.id))
                  }
                >
                  {pending === "deny" ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <X />
                  )}
                  Decline
                </Button>
                <Button
                  disabled={pending !== null}
                  onClick={() =>
                    run("approve", () => approveBooking(booking.id))
                  }
                >
                  {pending === "approve" ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    <Check />
                  )}
                  Approve
                </Button>
              </>
            ) : null}

            {booking.status === "CONFIRMED" && canDecide ? (
              showComplete ? (
                <>
                  <Button
                    variant="outline"
                    onClick={() => setShowComplete(false)}
                  >
                    Back
                  </Button>
                  <Button
                    disabled={pending !== null || !hobbsStart || !hobbsEnd}
                    onClick={() =>
                      run("complete", () =>
                        completeBooking({
                          bookingId: booking.id,
                          hobbsStart,
                          hobbsEnd,
                        }),
                      )
                    }
                  >
                    {pending === "complete" ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <Check />
                    )}
                    Log flight
                  </Button>
                </>
              ) : (
                <Button onClick={() => setShowComplete(true)}>
                  <Check />
                  Close out flight
                </Button>
              )
            ) : null}

            {canCancel &&
            booking.status !== "COMPLETED" &&
            booking.status !== "CANCELLED" &&
            !showComplete ? (
              <Button
                variant="dangerOutline"
                disabled={pending !== null}
                onClick={() => run("cancel", () => cancelBooking(booking.id))}
              >
                {pending === "cancel" ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Trash2 />
                )}
                Cancel booking
              </Button>
            ) : null}
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function Row({
  icon: Icon,
  label,
  children,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-3.5 shrink-0 text-[var(--muted-foreground)]" />
      <dt className="w-20 shrink-0 text-xs text-[var(--muted-foreground)]">
        {label}
      </dt>
      <dd className="min-w-0 flex-1 text-sm">{children}</dd>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                              Create booking                                */
/* -------------------------------------------------------------------------- */

export type NewBookingSeed = {
  aircraftId: string;
  date: string;
  startMinute: number;
  sessionMinutes: number;
  flightMinutes: number;
  instructorId?: string | null;
};

export function CreateBookingDialog({
  open,
  onOpenChange,
  seed,
  aircraft,
  instructors,
  students,
  role,
  currentUserId,
  timezone,
  granularity,
  requiresApproval,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seed: NewBookingSeed | null;
  aircraft: AircraftOption[];
  instructors: PersonOption[];
  students: PersonOption[];
  role: Role;
  currentUserId: string;
  timezone: string;
  granularity: number;
  requiresApproval: boolean;
}) {
  const router = useRouter();
  const [submitting, setSubmitting] = React.useState(false);
  const [conflicts, setConflicts] = React.useState<string[]>([]);

  const [aircraftId, setAircraftId] = React.useState("");
  const [instructorId, setInstructorId] = React.useState<string>("none");
  const [studentId, setStudentId] = React.useState<string>("none");
  const [startTime, setStartTime] = React.useState("09:00");
  const [sessionMinutes, setSessionMinutes] = React.useState(120);
  const [flightMinutes, setFlightMinutes] = React.useState(60);
  const [lessonName, setLessonName] = React.useState("");
  const [notes, setNotes] = React.useState("");

  React.useEffect(() => {
    if (!open || !seed) return;
    setConflicts([]);
    setAircraftId(seed.aircraftId);
    setStartTime(formatMinutes(seed.startMinute));
    setSessionMinutes(seed.sessionMinutes);
    setFlightMinutes(seed.flightMinutes);
    setInstructorId(seed.instructorId ?? "none");
    setStudentId(role === "STUDENT" ? currentUserId : "none");
    setLessonName("");
    setNotes("");
  }, [open, seed, role, currentUserId]);

  if (!seed) return null;

  const selectedAircraft = aircraft.find((a) => a.id === aircraftId);

  const startMinute = (() => {
    const [h, m] = startTime.split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  })();
  const endMinute = startMinute + sessionMinutes;

  const submit = async () => {
    setSubmitting(true);
    setConflicts([]);
    try {
      // Build the instants from the school's local date + wall-clock time.
      const startsAt = localToISO(seed.date, startMinute, timezone);
      const endsAt = localToISO(seed.date, endMinute, timezone);

      const result = await createBooking({
        aircraftId,
        instructorId: instructorId === "none" ? null : instructorId,
        studentId: studentId === "none" ? null : studentId,
        startsAt,
        endsAt,
        flightMinutes,
        flightType: instructorId === "none" ? "SOLO" : "TRAINING",
        lessonName: lessonName || null,
        notes: notes || null,
      });

      if (result.ok) {
        toast.success(result.message);
        onOpenChange(false);
        router.refresh();
      } else {
        setConflicts(result.conflicts ?? []);
        toast.error(result.message);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const durations = [45, 60, 75, 90, 105, 120, 150, 180, 210, 240];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {role === "STUDENT" ? "Request a booking" : "New booking"}
          </DialogTitle>
          <DialogDescription>
            {formatISODate(seed.date)} · {formatMinutes(startMinute)}–
            {formatMinutes(endMinute)}
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="nb-aircraft">Aircraft</Label>
              <Select value={aircraftId} onValueChange={setAircraftId}>
                <SelectTrigger id="nb-aircraft">
                  <SelectValue placeholder="Select an aircraft">
                    {selectedAircraft
                      ? `${selectedAircraft.tailNumber} · ${selectedAircraft.type}`
                      : undefined}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {aircraft.map((a) => (
                    <SelectItem
                      key={a.id}
                      value={a.id}
                      disabled={a.status !== "AIRWORTHY"}
                    >
                      {a.tailNumber} · {a.type}
                      {a.status !== "AIRWORTHY" ? " (unavailable)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nb-instructor">Instructor</Label>
              <Select value={instructorId} onValueChange={setInstructorId}>
                <SelectTrigger id="nb-instructor">
                  <SelectValue>
                    {instructorId === "none"
                      ? "No instructor (solo)"
                      : instructors.find((i) => i.id === instructorId)?.name}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No instructor (solo)</SelectItem>
                  {instructors.map((i) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {role !== "STUDENT" ? (
              <div className="space-y-1.5">
                <Label htmlFor="nb-student">Student</Label>
                <Select value={studentId} onValueChange={setStudentId}>
                  <SelectTrigger id="nb-student">
                    <SelectValue>
                      {studentId === "none"
                        ? "Not assigned"
                        : students.find((s) => s.id === studentId)?.name}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Not assigned</SelectItem>
                    {students.map((s) => (
                      <SelectItem key={s.id} value={s.id}>
                        {s.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <Label htmlFor="nb-start">Start time</Label>
              <Input
                id="nb-start"
                type="time"
                step={granularity * 60}
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nb-session">Session length</Label>
              <Select
                value={String(sessionMinutes)}
                onValueChange={(v) => setSessionMinutes(Number(v))}
              >
                <SelectTrigger id="nb-session">
                  <SelectValue>{formatDuration(sessionMinutes)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {durations.map((d) => (
                    <SelectItem key={d} value={String(d)}>
                      {formatDuration(d)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="nb-flight">Airborne time</Label>
              <Select
                value={String(flightMinutes)}
                onValueChange={(v) => setFlightMinutes(Number(v))}
              >
                <SelectTrigger id="nb-flight">
                  <SelectValue>{formatDuration(flightMinutes)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {durations
                    .filter((d) => d <= sessionMinutes)
                    .map((d) => (
                      <SelectItem key={d} value={String(d)}>
                        {formatDuration(d)}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nb-lesson">Lesson</Label>
            <Input
              id="nb-lesson"
              value={lessonName}
              onChange={(e) => setLessonName(e.target.value)}
              placeholder="Ex.13 — Circuits"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nb-notes">Notes</Label>
            <Textarea
              id="nb-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Anything the instructor should know"
            />
          </div>

          {conflicts.length > 0 ? (
            <div className="space-y-1 rounded-md bg-[var(--danger-subtle)] p-2.5">
              {conflicts.map((c) => (
                <p
                  key={c}
                  className="flex items-start gap-1.5 text-xs text-[var(--danger)]"
                >
                  <AlertTriangle className="mt-px size-3.5 shrink-0" />
                  {c}
                </p>
              ))}
            </div>
          ) : null}

          {role === "STUDENT" && requiresApproval ? (
            <p className="rounded-md bg-[var(--surface)] p-2.5 text-xs text-[var(--muted-foreground)]">
              Your request goes to the office for approval. You'll see it on the
              schedule as pending until it's confirmed.
            </p>
          ) : null}
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={submitting || !aircraftId}>
            {submitting ? <Loader2 className="animate-spin" /> : null}
            {role === "STUDENT" ? "Send request" : "Create booking"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Converts a local date + minutes in the school's timezone to a UTC ISO string.
 * Mirrors `fromZoned` on the server; kept here so the dialog can build the
 * payload without a round trip.
 */
export function localToISO(
  isoDate: string,
  minutes: number,
  timeZone: string,
): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const naive = Date.UTC(
    year,
    month - 1,
    day,
    Math.floor(minutes / 60),
    minutes % 60,
  );
  const offsetAt = (instant: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hour12: false,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(new Date(instant));
    const get = (t: string) =>
      Number(parts.find((p) => p.type === t)?.value ?? "0");
    let hour = get("hour");
    if (hour === 24) hour = 0;
    const asUtc = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      hour,
      get("minute"),
      get("second"),
    );
    return asUtc - instant;
  };
  let guess = naive - offsetAt(naive);
  guess = naive - offsetAt(guess);
  return new Date(guess).toISOString();
}
