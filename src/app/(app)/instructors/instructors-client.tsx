"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  CalendarOff,
  Clock,
  Loader2,
  Plane,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Avatar,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
} from "@/components/ui/primitives";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { dayName, formatISODate, formatMinutes, parseMinutes } from "@/lib/time";
import {
  createUnavailability,
  deleteUnavailability,
  setInstructorAvailability,
} from "@/app/actions/people";
import { localToISO } from "@/components/schedule/booking-dialogs";

type Window = { dayOfWeek: number; startMinute: number; endMinute: number };

type Block = {
  id: string;
  kind: string;
  reason: string | null;
  startISO: string;
  endISO: string;
};

export type InstructorRow = {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  ratings: string | null;
  notes: string | null;
  windows: Window[];
  weeklyHours: number;
  hoursFlown: number;
  upcoming: number;
  blocks: Block[];
};

const DAYS = [1, 2, 3, 4, 5, 6, 0];

const TIME_OFF_LABELS: Record<string, string> = {
  HOLIDAY: "Holiday",
  SICK: "Sickness",
  GROUND_DUTY: "Ground duty",
  OTHER: "Other",
};

export function InstructorsClient({
  instructors,
  canEditAll,
  currentUserId,
  todayISO,
  timezone,
}: {
  instructors: InstructorRow[];
  canEditAll: boolean;
  currentUserId: string;
  todayISO: string;
  timezone: string;
}) {
  if (instructors.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={Plane}
          title="No instructors"
          description="Add instructors from Settings to start rostering."
        />
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {instructors.map((instructor) => (
        <InstructorCard
          key={instructor.id}
          instructor={instructor}
          canEdit={canEditAll || instructor.id === currentUserId}
          todayISO={todayISO}
          timezone={timezone}
        />
      ))}
    </div>
  );
}

function InstructorCard({
  instructor,
  canEdit,
  todayISO,
  timezone,
}: {
  instructor: InstructorRow;
  canEdit: boolean;
  todayISO: string;
  timezone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);

  const windowsByDay = React.useMemo(() => {
    const map = new Map<number, Window[]>();
    for (const w of instructor.windows) {
      const list = map.get(w.dayOfWeek) ?? [];
      list.push(w);
      map.set(w.dayOfWeek, list);
    }
    for (const list of map.values()) {
      list.sort((a, b) => a.startMinute - b.startMinute);
    }
    return map;
  }, [instructor.windows]);

  const removeBlock = async (id: string) => {
    setBusy(id);
    try {
      const result = await deleteUnavailability(id);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar name={instructor.name} />
          <div className="min-w-0">
            <CardTitle className="truncate">{instructor.name}</CardTitle>
            <p className="truncate text-2xs text-[var(--muted-foreground)]">
              {instructor.ratings ?? instructor.email}
            </p>
          </div>
        </div>
        {canEdit ? (
          <div className="flex shrink-0 gap-1.5">
            <TimeOffDialog
              instructorId={instructor.id}
              todayISO={todayISO}
              timezone={timezone}
            />
            <AvailabilityDialog
              instructorId={instructor.id}
              instructorName={instructor.name}
              windows={instructor.windows}
            />
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <div>
            <p className="text-2xs text-[var(--muted-foreground)]">
              Weekly availability
            </p>
            <p className="mt-0.5 text-sm font-semibold tnum">
              {instructor.weeklyHours.toFixed(1)}h
            </p>
          </div>
          <div>
            <p className="text-2xs text-[var(--muted-foreground)]">
              Hours instructed
            </p>
            <p className="mt-0.5 text-sm font-semibold tnum">
              {instructor.hoursFlown.toFixed(1)}h
            </p>
          </div>
          <div>
            <p className="text-2xs text-[var(--muted-foreground)]">
              Upcoming flights
            </p>
            <p className="mt-0.5 text-sm font-semibold tnum">
              {instructor.upcoming}
            </p>
          </div>
        </div>

        {/* Weekly pattern strip */}
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-2xs font-medium text-[var(--muted-foreground)]">
            <Clock className="size-3" />
            Recurring weekly pattern
          </p>
          <div className="grid grid-cols-7 gap-1">
            {DAYS.map((dow) => {
              const windows = windowsByDay.get(dow) ?? [];
              const working = windows.length > 0;
              return (
                <div
                  key={dow}
                  className={cn(
                    "rounded-md border p-1.5 text-center",
                    working
                      ? "border-[var(--accent)]/30 bg-[var(--accent-subtle)]"
                      : "border-[var(--border)] bg-[var(--surface)]",
                  )}
                >
                  <p
                    className={cn(
                      "text-2xs font-medium",
                      working
                        ? "text-[var(--accent-subtle-foreground)]"
                        : "text-[var(--muted-foreground)]",
                    )}
                  >
                    {dayName(dow, true)}
                  </p>
                  {working ? (
                    windows.map((w, i) => (
                      <p
                        key={i}
                        className="mt-0.5 text-2xs text-[var(--accent-subtle-foreground)] tnum"
                      >
                        {formatMinutes(w.startMinute)}
                        <br />
                        {formatMinutes(w.endMinute)}
                      </p>
                    ))
                  ) : (
                    <p className="mt-0.5 text-2xs text-[var(--muted-foreground)]">
                      —
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Time off */}
        <div>
          <p className="mb-1.5 flex items-center gap-1.5 text-2xs font-medium text-[var(--muted-foreground)]">
            <CalendarOff className="size-3" />
            Upcoming time off
          </p>
          {instructor.blocks.length === 0 ? (
            <p className="rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-2xs text-[var(--muted-foreground)]">
              Nothing booked off.
            </p>
          ) : (
            <div className="space-y-1">
              {instructor.blocks.map((block) => (
                <div
                  key={block.id}
                  className="flex items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5"
                >
                  <Badge
                    variant={block.kind === "HOLIDAY" ? "accent" : "warning"}
                  >
                    {block.kind.replace("_", " ").toLowerCase()}
                  </Badge>
                  <span className="min-w-0 flex-1 truncate text-2xs">
                    {block.reason ?? "Unavailable"}
                  </span>
                  <span className="shrink-0 text-2xs text-[var(--muted-foreground)] tnum">
                    {formatISODate(block.startISO, false)}
                    {block.startISO !== block.endISO
                      ? ` → ${formatISODate(block.endISO, false)}`
                      : ""}
                  </span>
                  {canEdit ? (
                    <Button
                      variant="ghost"
                      size="iconSm"
                      aria-label="Remove"
                      disabled={busy !== null}
                      onClick={() => removeBlock(block.id)}
                    >
                      {busy === block.id ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        <Trash2 />
                      )}
                    </Button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>

        {instructor.notes ? (
          <p className="rounded-md bg-[var(--surface)] p-2.5 text-2xs text-[var(--muted-foreground)]">
            {instructor.notes}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ------------------------- Weekly pattern editor -------------------------- */

function AvailabilityDialog({
  instructorId,
  instructorName,
  windows,
}: {
  instructorId: string;
  instructorName: string;
  windows: Window[];
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [draft, setDraft] = React.useState<Window[]>(windows);

  React.useEffect(() => {
    if (open) setDraft(windows);
  }, [open, windows]);

  const forDay = (dow: number) => draft.filter((w) => w.dayOfWeek === dow);

  const setDay = (dow: number, next: Window[]) => {
    setDraft([...draft.filter((w) => w.dayOfWeek !== dow), ...next]);
  };

  const submit = async () => {
    setSaving(true);
    try {
      const result = await setInstructorAvailability({
        instructorId,
        windows: draft,
      });
      if (result.ok) {
        toast.success(result.message);
        setOpen(false);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Clock />
          Set hours
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Weekly availability</DialogTitle>
          <DialogDescription>
            {instructorName}&apos;s recurring pattern. The slot finder will only
            ever offer times inside these windows.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-2">
          {DAYS.map((dow) => {
            const dayWindows = forDay(dow);
            return (
              <div
                key={dow}
                className="flex flex-wrap items-center gap-2 rounded-md border border-[var(--border)] p-2.5"
              >
                <span className="w-20 shrink-0 text-xs font-medium">
                  {dayName(dow)}
                </span>

                {dayWindows.length === 0 ? (
                  <span className="flex-1 text-xs text-[var(--muted-foreground)]">
                    Not available
                  </span>
                ) : (
                  <div className="flex min-w-0 flex-1 flex-wrap gap-2">
                    {dayWindows.map((w, index) => (
                      <div key={index} className="flex items-center gap-1">
                        <Input
                          type="time"
                          step={900}
                          value={formatMinutes(w.startMinute)}
                          onChange={(e) => {
                            const next = [...dayWindows];
                            next[index] = {
                              ...w,
                              startMinute: parseMinutes(e.target.value),
                            };
                            setDay(dow, next);
                          }}
                          className="w-[104px]"
                        />
                        <span className="text-xs text-[var(--muted-foreground)]">
                          to
                        </span>
                        <Input
                          type="time"
                          step={900}
                          value={formatMinutes(w.endMinute)}
                          onChange={(e) => {
                            const next = [...dayWindows];
                            next[index] = {
                              ...w,
                              endMinute: parseMinutes(e.target.value),
                            };
                            setDay(dow, next);
                          }}
                          className="w-[104px]"
                        />
                        <Button
                          variant="ghost"
                          size="iconSm"
                          aria-label="Remove window"
                          onClick={() =>
                            setDay(
                              dow,
                              dayWindows.filter((_, i) => i !== index),
                            )
                          }
                        >
                          <X />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}

                <Button
                  variant="outline"
                  size="sm"
                  className="ml-auto shrink-0"
                  onClick={() =>
                    setDay(dow, [
                      ...dayWindows,
                      {
                        dayOfWeek: dow,
                        startMinute: 9 * 60,
                        endMinute: 17 * 60,
                      },
                    ])
                  }
                >
                  <Plus />
                  Window
                </Button>
              </div>
            );
          })}
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : null}
            Save pattern
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ------------------------------- Time off --------------------------------- */

function TimeOffDialog({
  instructorId,
  todayISO,
  timezone,
}: {
  instructorId: string;
  todayISO: string;
  timezone: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [kind, setKind] = React.useState("HOLIDAY");
  const [reason, setReason] = React.useState("");
  const [from, setFrom] = React.useState(todayISO);
  const [to, setTo] = React.useState(todayISO);
  const [allDay, setAllDay] = React.useState(true);
  const [startTime, setStartTime] = React.useState("09:00");
  const [endTime, setEndTime] = React.useState("17:00");

  const submit = async () => {
    setSaving(true);
    try {
      const result = await createUnavailability({
        instructorId,
        startsAt: localToISO(
          from,
          allDay ? 0 : parseMinutes(startTime),
          timezone,
        ),
        endsAt: localToISO(
          to,
          allDay ? 24 * 60 : parseMinutes(endTime),
          timezone,
        ),
        kind,
        reason: reason || null,
      });
      if (result.ok) {
        toast.success(result.message);
        setOpen(false);
        setReason("");
        router.refresh();
      } else {
        toast.error(result.message);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <CalendarOff />
          Block out
        </Button>
      </DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Block out time</DialogTitle>
          <DialogDescription>
            Holidays, sickness, ground school — anything that takes you off the
            flying roster.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="to-kind">Reason type</Label>
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger id="to-kind">
                <SelectValue>{TIME_OFF_LABELS[kind]}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="HOLIDAY">Holiday</SelectItem>
                <SelectItem value="SICK">Sickness</SelectItem>
                <SelectItem value="GROUND_DUTY">Ground duty</SelectItem>
                <SelectItem value="OTHER">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="to-from">From</Label>
              <Input
                id="to-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="to-to">To</Label>
              <Input
                id="to-to"
                type="date"
                value={to}
                min={from}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={allDay}
              onChange={(e) => setAllDay(e.target.checked)}
              className="size-3.5 accent-[var(--accent)]"
            />
            <span className="text-xs">All day</span>
          </label>

          {!allDay ? (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="to-start">Start</Label>
                <Input
                  id="to-start"
                  type="time"
                  step={900}
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="to-end">End</Label>
                <Input
                  id="to-end"
                  type="time"
                  step={900}
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                />
              </div>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="to-reason">Note</Label>
            <Input
              id="to-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Annual leave"
            />
          </div>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving}>
            {saving ? <Loader2 className="animate-spin" /> : null}
            Block out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
