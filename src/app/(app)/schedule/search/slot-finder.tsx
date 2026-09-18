"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  Clock,
  Loader2,
  Plane,
  Search,
  SlidersHorizontal,
  Sparkles,
  User,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Badge,
  EmptyState,
  Input,
  Label,
  Separator,
} from "@/components/ui/primitives";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DayOfWeekPicker, MultiSelect } from "@/components/ui/multi-select";
import { PageHeader } from "@/components/app-shell";
import {
  CreateBookingDialog,
  type NewBookingSeed,
  type PersonOption,
} from "@/components/schedule/booking-dialogs";
import {
  addDaysISO,
  dayName,
  formatDuration,
  formatISODate,
  formatMinutes,
  parseMinutes,
  relativeDayLabel,
} from "@/lib/time";
import { cn } from "@/lib/utils";
import { searchSlots, type SearchResponse } from "@/app/actions/search";
import type { Slot } from "@/lib/availability";
import type { Role, AircraftStatus } from "@/db/schema";

type AircraftLite = {
  id: string;
  tailNumber: string;
  type: string;
  typeCode: string;
  status: AircraftStatus;
};

type Settings = {
  timezone: string;
  dayStartMinute: number;
  dayEndMinute: number;
  granularity: number;
  weekdaySessionMinutes: number;
  weekendSessionMinutes: number;
  requireBookingApproval: boolean;
};

const FLIGHT_LENGTHS = [
  { value: 45, label: "45 minutes" },
  { value: 60, label: "1 hour" },
  { value: 90, label: "1 hour 30" },
  { value: 120, label: "2 hours" },
  { value: 180, label: "3 hours" },
];

const TIME_PRESETS = [
  { label: "Any time", start: 0, end: 1440 },
  { label: "Mornings", start: 8 * 60, end: 13 * 60 },
  { label: "Afternoons", start: 12 * 60, end: 18 * 60 },
  { label: "After 4pm", start: 16 * 60, end: 20 * 60 },
];

export function SlotFinder({
  aircraft,
  types,
  instructors,
  students,
  settings,
  role,
  currentUserId,
  todayISO,
  defaultTo,
}: {
  aircraft: AircraftLite[];
  types: { code: string; label: string; hint?: string }[];
  instructors: PersonOption[];
  students: PersonOption[];
  settings: Settings;
  role: Role;
  currentUserId: string;
  todayISO: string;
  defaultTo: string;
}) {
  const router = useRouter();

  /* ------------------------------- Criteria ------------------------------- */
  const [aircraftIds, setAircraftIds] = React.useState<string[]>([]);
  const [typeCodes, setTypeCodes] = React.useState<string[]>([]);
  const [instructorIds, setInstructorIds] = React.useState<string[]>([]);
  const [soloOnly, setSoloOnly] = React.useState(false);
  const [daysOfWeek, setDaysOfWeek] = React.useState<number[]>([]);
  const [earliest, setEarliest] = React.useState("08:00");
  const [latest, setLatest] = React.useState("20:00");
  const [dateFrom, setDateFrom] = React.useState(todayISO);
  const [dateTo, setDateTo] = React.useState(defaultTo);
  const [flightMinutes, setFlightMinutes] = React.useState(60);
  const [useTemplate, setUseTemplate] = React.useState(true);
  const [sessionMinutes, setSessionMinutes] = React.useState(120);

  const [result, setResult] = React.useState<SearchResponse | null>(null);
  const [searching, setSearching] = React.useState(false);
  const [seed, setSeed] = React.useState<NewBookingSeed | null>(null);
  const [showFilters, setShowFilters] = React.useState(false);

  const run = React.useCallback(async () => {
    setSearching(true);
    try {
      const response = await searchSlots({
        aircraftIds,
        typeCodes,
        instructorIds,
        soloOnly,
        daysOfWeek,
        earliestMinute: parseMinutes(earliest),
        latestMinute: parseMinutes(latest),
        dateFrom,
        dateTo,
        flightMinutes,
        sessionMinutes: useTemplate ? null : sessionMinutes,
      });
      setResult(response);
      setShowFilters(false);
    } finally {
      setSearching(false);
    }
  }, [
    aircraftIds,
    typeCodes,
    instructorIds,
    soloOnly,
    daysOfWeek,
    earliest,
    latest,
    dateFrom,
    dateTo,
    flightMinutes,
    useTemplate,
    sessionMinutes,
  ]);

  // Run once on mount so the page never opens empty.
  React.useEffect(() => {
    void run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const reset = () => {
    setAircraftIds([]);
    setTypeCodes([]);
    setInstructorIds([]);
    setSoloOnly(false);
    setDaysOfWeek([]);
    setEarliest("08:00");
    setLatest("20:00");
    setDateFrom(todayISO);
    setDateTo(defaultTo);
    setFlightMinutes(60);
    setUseTemplate(true);
  };

  const activeFilters =
    aircraftIds.length +
    typeCodes.length +
    instructorIds.length +
    daysOfWeek.length +
    (soloOnly ? 1 : 0) +
    (earliest !== "08:00" || latest !== "20:00" ? 1 : 0);

  const goToSlot = (slot: Slot) => {
    router.push(
      `/schedule?date=${slot.date}&highlightAircraft=${slot.aircraftId}&highlightStart=${slot.startMinute}&highlightEnd=${slot.endMinute}`,
    );
  };

  const bookSlot = (slot: Slot) => {
    setSeed({
      aircraftId: slot.aircraftId,
      date: slot.date,
      startMinute: slot.startMinute,
      sessionMinutes: slot.sessionMinutes,
      flightMinutes: slot.flightMinutes,
      instructorId: slot.instructorId,
    });
  };

  /* ----------------------------- Result grouping -------------------------- */

  const grouped = React.useMemo(() => {
    if (!result) return [];
    const map = new Map<string, Slot[]>();
    for (const slot of result.slots) {
      const list = map.get(slot.date) ?? [];
      list.push(slot);
      map.set(slot.date, list);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [result]);

  const criteriaPanel = (
    <div className="space-y-4">
      <div className="space-y-1.5">
        <Label>Aircraft</Label>
        <MultiSelect
          options={aircraft.map((a) => ({
            value: a.id,
            label: a.tailNumber,
            hint:
              a.status === "AIRWORTHY"
                ? a.type
                : `${a.type} · unavailable`,
          }))}
          selected={aircraftIds}
          onChange={(next) => {
            setAircraftIds(next);
            if (next.length > 0) setTypeCodes([]);
          }}
          placeholder="Any aircraft"
          searchPlaceholder="Search tail numbers…"
        />
      </div>

      <div className="space-y-1.5">
        <Label>…or any aircraft of type</Label>
        <MultiSelect
          options={types.map((t) => ({
            value: t.code,
            label: t.label,
            hint: t.hint,
          }))}
          selected={typeCodes}
          onChange={(next) => {
            setTypeCodes(next);
            if (next.length > 0) setAircraftIds([]);
          }}
          placeholder="Any type"
          searchPlaceholder="Search types…"
          disabled={aircraftIds.length > 0}
        />
      </div>

      <Separator />

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label>Instructor</Label>
          <label className="flex cursor-pointer items-center gap-1.5 text-2xs text-[var(--muted-foreground)]">
            <input
              type="checkbox"
              checked={soloOnly}
              onChange={(e) => {
                setSoloOnly(e.target.checked);
                if (e.target.checked) setInstructorIds([]);
              }}
              className="size-3 accent-[var(--accent)]"
            />
            Solo / hire only
          </label>
        </div>
        <MultiSelect
          options={instructors.map((i) => ({
            value: i.id,
            label: i.name,
            hint: i.hint,
          }))}
          selected={instructorIds}
          onChange={setInstructorIds}
          placeholder="Any instructor"
          searchPlaceholder="Search instructors…"
          disabled={soloOnly}
        />
      </div>

      <Separator />

      <div className="space-y-1.5">
        <Label>Days I can fly</Label>
        <DayOfWeekPicker selected={daysOfWeek} onChange={setDaysOfWeek} />
        <p className="text-2xs text-[var(--muted-foreground)]">
          {daysOfWeek.length === 0
            ? "Any day of the week"
            : daysOfWeek
                .slice()
                .sort()
                .map((d) => dayName(d, true))
                .join(", ")}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label>Time of day</Label>
        <div className="flex flex-wrap gap-1">
          {TIME_PRESETS.map((preset) => {
            const active =
              parseMinutes(earliest) === preset.start &&
              parseMinutes(latest) === preset.end;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => {
                  setEarliest(formatMinutes(preset.start));
                  setLatest(formatMinutes(preset.end));
                }}
                className={cn(
                  "rounded-md border px-2 py-1 text-2xs font-medium transition-colors",
                  active
                    ? "border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent-subtle-foreground)]"
                    : "border-[var(--border-strong)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]",
                )}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <div>
            <Input
              type="time"
              step={settings.granularity * 60}
              value={earliest}
              onChange={(e) => setEarliest(e.target.value)}
              aria-label="Earliest start"
            />
          </div>
          <div>
            <Input
              type="time"
              step={settings.granularity * 60}
              value={latest}
              onChange={(e) => setLatest(e.target.value)}
              aria-label="Latest finish"
            />
          </div>
        </div>
      </div>

      <Separator />

      <div className="space-y-1.5">
        <Label>Between these dates</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="date"
            value={dateFrom}
            min={todayISO}
            onChange={(e) => setDateFrom(e.target.value)}
            aria-label="From date"
          />
          <Input
            type="date"
            value={dateTo}
            min={dateFrom}
            onChange={(e) => setDateTo(e.target.value)}
            aria-label="To date"
          />
        </div>
        <div className="flex flex-wrap gap-1 pt-1">
          {[
            { label: "Next 2 weeks", days: 14 },
            { label: "Next month", days: 30 },
            { label: "Next 3 months", days: 90 },
          ].map((range) => (
            <button
              key={range.label}
              type="button"
              onClick={() => {
                setDateFrom(todayISO);
                setDateTo(addDaysISO(todayISO, range.days));
              }}
              className={cn(
                "rounded-md border px-2 py-1 text-2xs font-medium transition-colors",
                dateFrom === todayISO &&
                  dateTo === addDaysISO(todayISO, range.days)
                  ? "border-[var(--accent)] bg-[var(--accent-subtle)] text-[var(--accent-subtle-foreground)]"
                  : "border-[var(--border-strong)] text-[var(--muted-foreground)] hover:bg-[var(--muted)]",
              )}
            >
              {range.label}
            </button>
          ))}
        </div>
      </div>

      <Separator />

      <div className="space-y-1.5">
        <Label htmlFor="flight-length">Airborne time</Label>
        <Select
          value={String(flightMinutes)}
          onValueChange={(v) => setFlightMinutes(Number(v))}
        >
          <SelectTrigger id="flight-length">
            <SelectValue>
              {FLIGHT_LENGTHS.find((f) => f.value === flightMinutes)?.label}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {FLIGHT_LENGTHS.map((f) => (
              <SelectItem key={f.value} value={String(f.value)}>
                {f.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5">
        <label className="flex cursor-pointer items-start gap-2">
          <input
            type="checkbox"
            checked={useTemplate}
            onChange={(e) => setUseTemplate(e.target.checked)}
            className="mt-0.5 size-3.5 accent-[var(--accent)]"
          />
          <span className="min-w-0">
            <span className="block text-xs font-medium">
              Use the school's session templates
            </span>
            <span className="mt-0.5 block text-2xs text-[var(--muted-foreground)]">
              {formatDuration(flightMinutes)} airborne blocks{" "}
              <span className="font-medium text-[var(--foreground)]">
                {formatDuration(
                  flightMinutes + (settings.weekdaySessionMinutes - 60),
                )}
              </span>{" "}
              on weekdays and{" "}
              <span className="font-medium text-[var(--foreground)]">
                {formatDuration(
                  flightMinutes + (settings.weekendSessionMinutes - 60),
                )}
              </span>{" "}
              at weekends, allowing for briefing and debrief.
            </span>
          </span>
        </label>

        {!useTemplate ? (
          <div className="space-y-1.5 pt-1">
            <Label htmlFor="session-length">Total session length</Label>
            <Select
              value={String(sessionMinutes)}
              onValueChange={(v) => setSessionMinutes(Number(v))}
            >
              <SelectTrigger id="session-length">
                <SelectValue>{formatDuration(sessionMinutes)}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {[60, 75, 90, 105, 120, 150, 180, 210, 240].map((d) => (
                  <SelectItem key={d} value={String(d)}>
                    {formatDuration(d)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>

      <div className="flex gap-2 pt-1">
        <Button onClick={run} disabled={searching} className="flex-1">
          {searching ? (
            <Loader2 className="animate-spin" />
          ) : (
            <Search />
          )}
          Find slots
        </Button>
        <Button variant="outline" onClick={reset} disabled={searching}>
          Reset
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex h-[calc(100dvh-3rem)] flex-col overflow-hidden lg:h-dvh">
      <PageHeader
        title="Find a slot"
        description="Set your constraints once. Every matching slot across the range, ranked — no paging through a calendar."
        actions={
          <Button
            variant="outline"
            size="sm"
            className="lg:hidden"
            onClick={() => setShowFilters((v) => !v)}
          >
            <SlidersHorizontal />
            Criteria
            {activeFilters > 0 ? (
              <Badge variant="accent" className="ml-0.5">
                {activeFilters}
              </Badge>
            ) : null}
          </Button>
        }
      />

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* --------------------------- Criteria --------------------------- */}
        <aside
          className={cn(
            "shrink-0 overflow-y-auto scrollbar-thin border-b border-[var(--border)]",
            "lg:block lg:w-[300px] lg:border-r lg:border-b-0",
            showFilters ? "block" : "hidden",
          )}
        >
          <div className="p-4">{criteriaPanel}</div>
        </aside>

        {/* ---------------------------- Results ---------------------------- */}
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {result && result.slots.length > 0 ? (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--border)] px-4 py-2 sm:px-6">
              <span className="flex items-center gap-1.5 text-xs font-medium">
                <Zap className="size-3.5 text-[var(--accent)]" />
                {result.totalFound} slot{result.totalFound === 1 ? "" : "s"}
              </span>
              <span className="text-xs text-[var(--muted-foreground)]">
                across {result.daysScanned} matching day
                {result.daysScanned === 1 ? "" : "s"}
              </span>
              <span className="ml-auto text-2xs text-[var(--muted-foreground)] tnum">
                searched in {result.elapsedMs.toFixed(0)}ms
              </span>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto scrollbar-thin">
            {!result ? (
              // Covers both the mount tick before the first search fires and
              // the search itself — otherwise the page flashes empty.
              <div className="flex h-64 flex-col items-center justify-center gap-2">
                <Loader2 className="size-5 animate-spin text-[var(--muted-foreground)]" />
                <p className="text-xs text-[var(--muted-foreground)]">
                  Searching every aircraft and instructor…
                </p>
              </div>
            ) : result.message ? (
              <EmptyState
                icon={Search}
                title="Nothing matches yet"
                description={result.message}
              />
            ) : result.slots.length === 0 ? (
              <EmptyState
                icon={CalendarDays}
                title="No slots match those criteria"
                description="Try widening the date range, adding another instructor or aircraft, or relaxing the time of day."
                action={
                  <Button variant="outline" size="sm" onClick={reset}>
                    Reset criteria
                  </Button>
                }
              />
            ) : (
              <div className="divide-y divide-[var(--border)]">
                {grouped.map(([date, slots], groupIndex) => (
                  <section key={date}>
                    <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 py-1.5 backdrop-blur-sm sm:px-6">
                      <span className="text-xs font-semibold">
                        {formatISODate(date)}
                      </span>
                      <span className="text-2xs text-[var(--muted-foreground)]">
                        {relativeDayLabel(date, todayISO) === formatISODate(date)
                          ? ""
                          : relativeDayLabel(date, todayISO)}
                      </span>
                      {groupIndex === 0 ? (
                        <Badge variant="accent" className="ml-auto">
                          <Sparkles className="size-2.5" />
                          Best match
                        </Badge>
                      ) : (
                        <span className="ml-auto text-2xs text-[var(--muted-foreground)]">
                          {slots.length} option{slots.length === 1 ? "" : "s"}
                        </span>
                      )}
                    </header>

                    {slots.map((slot) => (
                      <SlotRow
                        key={slot.key}
                        slot={slot}
                        onBook={() => bookSlot(slot)}
                        onView={() => goToSlot(slot)}
                        role={role}
                      />
                    ))}
                  </section>
                ))}

                {result && result.totalFound > result.slots.length ? (
                  <p className="px-4 py-4 text-center text-xs text-[var(--muted-foreground)] sm:px-6">
                    Showing the top {result.slots.length} of{" "}
                    {result.totalFound} matches. Narrow the criteria to see
                    fewer, better-targeted options.
                  </p>
                ) : null}
              </div>
            )}
          </div>
        </div>
      </div>

      <CreateBookingDialog
        open={seed !== null}
        onOpenChange={(open) => !open && setSeed(null)}
        seed={seed}
        aircraft={aircraft}
        instructors={instructors}
        students={students}
        role={role}
        currentUserId={currentUserId}
        timezone={settings.timezone}
        granularity={settings.granularity}
        requiresApproval={settings.requireBookingApproval}
      />
    </div>
  );
}

function SlotRow({
  slot,
  onBook,
  onView,
  role,
}: {
  slot: Slot;
  onBook: () => void;
  onView: () => void;
  role: Role;
}) {
  const actions = (
    <>
      <Button variant="ghost" size="sm" onClick={onView}>
        View day
        <ArrowRight />
      </Button>
      <Button size="sm" onClick={onBook}>
        {role === "STUDENT" ? "Request" : "Book"}
      </Button>
    </>
  );

  return (
    <div className="border-b border-[var(--border)] px-4 py-2.5 transition-colors last:border-0 hover:bg-[var(--surface)] sm:px-6">
      <div className="flex items-start gap-3 sm:items-center sm:gap-4">
        <div className="flex w-[86px] shrink-0 flex-col sm:w-[104px]">
          <span className="text-sm font-semibold tnum">
            {formatMinutes(slot.startMinute)}
          </span>
          <span className="text-2xs text-[var(--muted-foreground)] tnum">
            to {formatMinutes(slot.endMinute)}
          </span>
        </div>

        {/* Stacks on a phone, spreads onto one dense line from `sm` up. */}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-4 sm:gap-y-1">
          <span className="flex min-w-0 items-center gap-1.5 text-xs">
            <Plane className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <span className="font-medium">{slot.tailNumber}</span>
            <span className="truncate text-[var(--muted-foreground)]">
              {slot.aircraftType}
            </span>
          </span>

          <span className="flex min-w-0 items-center gap-1.5 text-xs">
            <User className="size-3.5 shrink-0 text-[var(--muted-foreground)]" />
            <span className="truncate">{slot.instructorName ?? "Solo"}</span>
          </span>

          <span className="flex items-center gap-1.5 text-xs text-[var(--muted-foreground)]">
            <Clock className="size-3.5 shrink-0" />
            <span className="truncate">
              {formatDuration(slot.sessionMinutes)} session ·{" "}
              {formatDuration(slot.flightMinutes)} airborne
            </span>
          </span>

          {slot.reasons.length > 0 ? (
            <span className="hidden text-2xs text-[var(--muted-foreground)] xl:inline">
              {slot.reasons[slot.reasons.length - 1]}
            </span>
          ) : null}
        </div>

        <div className="hidden shrink-0 items-center gap-1.5 sm:flex">
          {actions}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-end gap-1.5 sm:hidden">
        {actions}
      </div>
    </div>
  );
}
