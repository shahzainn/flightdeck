"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Building2,
  Clock,
  Loader2,
  Pencil,
  Plus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Avatar,
  Badge,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input,
  Label,
  Separator,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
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
import { formatDuration, formatMinutes, parseMinutes } from "@/lib/time";
import { saveSettings } from "@/app/actions/settings";
import { saveUser, setUserActive } from "@/app/actions/people";
import type { Role } from "@/db/schema";

type SettingsValues = {
  name: string;
  icaoCode: string;
  timezone: string;
  currency: string;
  dayStartMinute: number;
  dayEndMinute: number;
  slotGranularity: number;
  weekdaySessionMinutes: number;
  weekendSessionMinutes: number;
  maintenanceWarningHours: string;
  requireBookingApproval: boolean;
  vatRate: string;
};

type Person = {
  id: string;
  name: string;
  firstName: string;
  lastName: string;
  email: string;
  role: Role;
  phone: string | null;
  active: boolean;
  licenceType: string | null;
  instructorRatings: string | null;
  medicalExpiry: string | null;
  soloCleared: boolean;
  addressLine1: string | null;
  city: string | null;
  postcode: string | null;
  notes: string | null;
};

const ROLE_LABEL: Record<Role, string> = {
  OWNER: "Owner",
  ADMIN: "Administrator",
  INSTRUCTOR: "Instructor",
  STUDENT: "Student",
  MECHANIC: "Engineer",
};

const TIMEZONES = [
  "Europe/London",
  "Europe/Dublin",
  "Europe/Paris",
  "Europe/Berlin",
  "Europe/Madrid",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Australia/Sydney",
  "Pacific/Auckland",
];

export function SettingsClient({
  settings,
  people,
  currentUserId,
  currentUserRole,
}: {
  settings: SettingsValues;
  people: Person[];
  currentUserId: string;
  currentUserRole: Role;
}) {
  return (
    <Tabs defaultValue="school">
      <TabsList>
        <TabsTrigger value="school">
          <Building2 className="size-3.5" />
          School
        </TabsTrigger>
        <TabsTrigger value="sessions">
          <Clock className="size-3.5" />
          Sessions
        </TabsTrigger>
        <TabsTrigger value="people">
          <Users className="size-3.5" />
          People
          <Badge variant="default">{people.length}</Badge>
        </TabsTrigger>
      </TabsList>

      <SettingsForms
        settings={settings}
        people={people}
        currentUserId={currentUserId}
        currentUserRole={currentUserRole}
      />
    </Tabs>
  );
}

function SettingsForms({
  settings,
  people,
  currentUserId,
  currentUserRole,
}: {
  settings: SettingsValues;
  people: Person[];
  currentUserId: string;
  currentUserRole: Role;
}) {
  const router = useRouter();
  const [values, setValues] = React.useState(settings);
  const [saving, setSaving] = React.useState(false);

  const set = <K extends keyof SettingsValues>(
    key: K,
    value: SettingsValues[K],
  ) => setValues((v) => ({ ...v, [key]: value }));

  const dirty = JSON.stringify(values) !== JSON.stringify(settings);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await saveSettings(values);
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.message);
      }
    } finally {
      setSaving(false);
    }
  };

  const saveBar = dirty ? (
    <div className="sticky bottom-4 z-20 mt-4 flex items-center justify-between gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-raised)] px-3 py-2 shadow-md">
      <span className="text-xs text-[var(--muted-foreground)]">
        You have unsaved changes.
      </span>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={() => setValues(settings)}>
          Discard
        </Button>
        <Button size="sm" onClick={submit} disabled={saving}>
          {saving ? <Loader2 className="animate-spin" /> : null}
          Save changes
        </Button>
      </div>
    </div>
  ) : null;

  return (
    <>
      {/* ------------------------------ School ------------------------------ */}
      <TabsContent value="school" className="pt-4">
        <div className="max-w-2xl space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>School details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="st-name">School name</Label>
                  <Input
                    id="st-name"
                    value={values.name}
                    onChange={(e) => set("name", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="st-icao">Airfield (ICAO)</Label>
                  <Input
                    id="st-icao"
                    value={values.icaoCode}
                    onChange={(e) => set("icaoCode", e.target.value)}
                    placeholder="EGTB"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="st-tz">Timezone</Label>
                  <Select
                    value={values.timezone}
                    onValueChange={(v) => set("timezone", v)}
                  >
                    <SelectTrigger id="st-tz">
                      <SelectValue>
                        {values.timezone.replace("_", " ")}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {TIMEZONES.map((tz) => (
                        <SelectItem key={tz} value={tz}>
                          {tz.replace("_", " ")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-2xs text-[var(--muted-foreground)]">
                    All times on the schedule are shown in this zone.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="st-currency">Currency</Label>
                  <Select
                    value={values.currency}
                    onValueChange={(v) => set("currency", v)}
                  >
                    <SelectTrigger id="st-currency">
                      <SelectValue>{values.currency}</SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {["GBP", "EUR", "USD", "AUD", "CAD"].map((c) => (
                        <SelectItem key={c} value={c}>
                          {c}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <Separator />

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="st-start">Operating day starts</Label>
                  <Input
                    id="st-start"
                    type="time"
                    step={900}
                    value={formatMinutes(values.dayStartMinute)}
                    onChange={(e) =>
                      set("dayStartMinute", parseMinutes(e.target.value))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="st-end">Operating day ends</Label>
                  <Input
                    id="st-end"
                    type="time"
                    step={900}
                    value={formatMinutes(values.dayEndMinute)}
                    onChange={(e) =>
                      set("dayEndMinute", parseMinutes(e.target.value))
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="st-gran">Slot granularity</Label>
                  <Select
                    value={String(values.slotGranularity)}
                    onValueChange={(v) => set("slotGranularity", Number(v))}
                  >
                    <SelectTrigger id="st-gran">
                      <SelectValue>
                        {values.slotGranularity} minutes
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {[5, 10, 15, 30].map((g) => (
                        <SelectItem key={g} value={String(g)}>
                          {g} minutes
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Booking policy</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xs font-medium">
                    Require approval for student bookings
                  </p>
                  <p className="mt-0.5 text-2xs text-[var(--muted-foreground)]">
                    Students submit requests rather than booking directly. Staff
                    and instructors always book instantly.
                  </p>
                </div>
                <Switch
                  checked={values.requireBookingApproval}
                  onCheckedChange={(v) => set("requireBookingApproval", v)}
                />
              </div>

              <Separator />

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="st-warn">Maintenance warning threshold</Label>
                  <Input
                    id="st-warn"
                    type="number"
                    step="0.5"
                    inputMode="decimal"
                    value={values.maintenanceWarningHours}
                    onChange={(e) =>
                      set("maintenanceWarningHours", e.target.value)
                    }
                  />
                  <p className="text-2xs text-[var(--muted-foreground)]">
                    Flag an aircraft this many hours before its next check.
                  </p>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="st-vat">VAT rate (%)</Label>
                  <Input
                    id="st-vat"
                    type="number"
                    step="0.5"
                    inputMode="decimal"
                    value={values.vatRate}
                    onChange={(e) => set("vatRate", e.target.value)}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {saveBar}
        </div>
      </TabsContent>

      {/* ----------------------------- Sessions ----------------------------- */}
      <TabsContent value="sessions" className="pt-4">
        <div className="max-w-2xl space-y-4">
          <Card>
            <CardHeader>
              <div>
                <CardTitle>Session templates</CardTitle>
                <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
                  How long a slot is held for a one-hour flight
                </p>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="rounded-md bg-[var(--surface)] p-3 text-xs text-[var(--muted-foreground)]">
                A one-hour lesson doesn&apos;t take one hour of the aircraft.
                Walk-round, brief and debrief all sit inside the booking, and
                most schools run a tighter turnaround at weekends when demand is
                highest. These templates are what the slot finder uses when a
                student asks for an hour in the air.
              </p>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="st-weekday">Weekday session</Label>
                  <Select
                    value={String(values.weekdaySessionMinutes)}
                    onValueChange={(v) =>
                      set("weekdaySessionMinutes", Number(v))
                    }
                  >
                    <SelectTrigger id="st-weekday">
                      <SelectValue>
                        {formatDuration(values.weekdaySessionMinutes)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {[75, 90, 105, 120, 135, 150].map((m) => (
                        <SelectItem key={m} value={String(m)}>
                          {formatDuration(m)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-2xs text-[var(--muted-foreground)]">
                    {formatDuration(values.weekdaySessionMinutes - 60)} of
                    ground time either side.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="st-weekend">Weekend session</Label>
                  <Select
                    value={String(values.weekendSessionMinutes)}
                    onValueChange={(v) =>
                      set("weekendSessionMinutes", Number(v))
                    }
                  >
                    <SelectTrigger id="st-weekend">
                      <SelectValue>
                        {formatDuration(values.weekendSessionMinutes)}
                      </SelectValue>
                    </SelectTrigger>
                    <SelectContent>
                      {[75, 90, 105, 120, 135, 150].map((m) => (
                        <SelectItem key={m} value={String(m)}>
                          {formatDuration(m)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-2xs text-[var(--muted-foreground)]">
                    {formatDuration(values.weekendSessionMinutes - 60)} of
                    ground time either side.
                  </p>
                </div>
              </div>

              <div className="overflow-hidden rounded-md border border-[var(--border)]">
                <div className="border-b border-[var(--border)] bg-[var(--surface)] px-3 py-1.5">
                  <p className="text-2xs font-medium tracking-wide text-[var(--muted-foreground)] uppercase">
                    Worked examples
                  </p>
                </div>
                {[45, 60, 90, 120].map((flight) => (
                  <div
                    key={flight}
                    className="flex items-center justify-between border-b border-[var(--border)] px-3 py-2 last:border-0"
                  >
                    <span className="text-xs">
                      {formatDuration(flight)} airborne
                    </span>
                    <span className="text-2xs text-[var(--muted-foreground)] tnum">
                      {formatDuration(
                        flight + (values.weekdaySessionMinutes - 60),
                      )}{" "}
                      weekday ·{" "}
                      {formatDuration(
                        flight + (values.weekendSessionMinutes - 60),
                      )}{" "}
                      weekend
                    </span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {saveBar}
        </div>
      </TabsContent>

      {/* ------------------------------ People ------------------------------ */}
      <TabsContent value="people" className="pt-4">
        <PeoplePanel
          people={people}
          currentUserId={currentUserId}
          currentUserRole={currentUserRole}
        />
      </TabsContent>
    </>
  );
}

/* --------------------------------- People --------------------------------- */

function PeoplePanel({
  people,
  currentUserId,
  currentUserRole,
}: {
  people: Person[];
  currentUserId: string;
  currentUserRole: Role;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);

  const toggleActive = async (person: Person) => {
    setBusy(person.id);
    try {
      const result = await setUserActive(person.id, !person.active);
      if (result.ok) toast.success(result.message);
      else toast.error(result.message);
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const grouped = React.useMemo(() => {
    const order: Role[] = [
      "OWNER",
      "ADMIN",
      "INSTRUCTOR",
      "MECHANIC",
      "STUDENT",
    ];
    return order
      .map((role) => ({
        role,
        members: people.filter((p) => p.role === role),
      }))
      .filter((g) => g.members.length > 0);
  }, [people]);

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>User accounts</CardTitle>
          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            {people.filter((p) => p.active).length} active ·{" "}
            {people.filter((p) => !p.active).length} deactivated
          </p>
        </div>
        <UserDialog currentUserRole={currentUserRole} />
      </CardHeader>

      <div className="divide-y divide-[var(--border)]">
        {grouped.map((group) => (
          <div key={group.role}>
            <div className="bg-[var(--surface)] px-4 py-1.5">
              <p className="text-2xs font-medium tracking-wide text-[var(--muted-foreground)] uppercase">
                {ROLE_LABEL[group.role]}
                {group.members.length > 1 ? "s" : ""}
              </p>
            </div>
            {group.members.map((person) => (
              <div
                key={person.id}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5"
              >
                <Avatar name={person.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate text-xs font-medium">
                    {person.name}
                    {person.id === currentUserId ? (
                      <Badge variant="accent">You</Badge>
                    ) : null}
                    {!person.active ? (
                      <Badge variant="default">Deactivated</Badge>
                    ) : null}
                  </p>
                  <p className="truncate text-2xs text-[var(--muted-foreground)]">
                    {person.email}
                    {person.instructorRatings
                      ? ` · ${person.instructorRatings}`
                      : person.licenceType
                        ? ` · ${person.licenceType}`
                        : ""}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1.5">
                  <UserDialog
                    currentUserRole={currentUserRole}
                    initial={person}
                    trigger={
                      <Button variant="outline" size="iconSm" aria-label="Edit">
                        <Pencil />
                      </Button>
                    }
                  />
                  {person.id !== currentUserId ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy !== null}
                      onClick={() => toggleActive(person)}
                    >
                      {busy === person.id ? (
                        <Loader2 className="animate-spin" />
                      ) : null}
                      {person.active ? "Deactivate" : "Reactivate"}
                    </Button>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
    </Card>
  );
}

function UserDialog({
  initial,
  trigger,
  currentUserRole,
}: {
  initial?: Person;
  trigger?: React.ReactNode;
  currentUserRole: Role;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const blank = {
    firstName: "",
    lastName: "",
    email: "",
    role: "STUDENT" as Role,
    phone: "",
    licenceType: "",
    instructorRatings: "",
    medicalExpiry: "",
    soloCleared: false,
    active: true,
    addressLine1: "",
    city: "",
    postcode: "",
    notes: "",
    password: "",
  };

  const [values, setValues] = React.useState(blank);

  React.useEffect(() => {
    if (!open) return;
    setValues(
      initial
        ? {
            firstName: initial.firstName,
            lastName: initial.lastName,
            email: initial.email,
            role: initial.role,
            phone: initial.phone ?? "",
            licenceType: initial.licenceType ?? "",
            instructorRatings: initial.instructorRatings ?? "",
            medicalExpiry: initial.medicalExpiry ?? "",
            soloCleared: initial.soloCleared,
            active: initial.active,
            addressLine1: initial.addressLine1 ?? "",
            city: initial.city ?? "",
            postcode: initial.postcode ?? "",
            notes: initial.notes ?? "",
            password: "",
          }
        : blank,
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initial]);

  const set = <K extends keyof typeof values>(
    key: K,
    value: (typeof values)[K],
  ) => setValues((v) => ({ ...v, [key]: value }));

  const submit = async () => {
    setSaving(true);
    try {
      const result = await saveUser({
        id: initial?.id,
        ...values,
        password: values.password || null,
        medicalExpiry: values.medicalExpiry || null,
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

  const roles: Role[] =
    currentUserRole === "OWNER"
      ? ["OWNER", "ADMIN", "INSTRUCTOR", "STUDENT", "MECHANIC"]
      : ["ADMIN", "INSTRUCTOR", "STUDENT", "MECHANIC"];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm">
            <Plus />
            Add person
          </Button>
        )}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {initial ? `Edit ${initial.name}` : "Add a person"}
          </DialogTitle>
          <DialogDescription>
            Their role decides what they can see and do.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="u-first">First name</Label>
              <Input
                id="u-first"
                value={values.firstName}
                onChange={(e) => set("firstName", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="u-last">Last name</Label>
              <Input
                id="u-last"
                value={values.lastName}
                onChange={(e) => set("lastName", e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="u-email">Email</Label>
              <Input
                id="u-email"
                type="email"
                value={values.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="u-role">Role</Label>
              <Select
                value={values.role}
                onValueChange={(v) => set("role", v as Role)}
              >
                <SelectTrigger id="u-role">
                  <SelectValue>{ROLE_LABEL[values.role]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {roles.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="u-phone">Phone</Label>
              <Input
                id="u-phone"
                value={values.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="u-pass">
                {initial ? "New password (optional)" : "Initial password"}
              </Label>
              <Input
                id="u-pass"
                type="password"
                autoComplete="new-password"
                value={values.password}
                onChange={(e) => set("password", e.target.value)}
                placeholder={initial ? "Leave blank to keep" : "At least 8 characters"}
              />
            </div>
          </div>

          {values.role === "INSTRUCTOR" ? (
            <div className="space-y-1.5">
              <Label htmlFor="u-ratings">Ratings</Label>
              <Input
                id="u-ratings"
                value={values.instructorRatings}
                onChange={(e) => set("instructorRatings", e.target.value)}
                placeholder="FI(A), IR(A), CRI"
              />
            </div>
          ) : null}

          {values.role === "STUDENT" ? (
            <>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="u-licence">Licence being worked towards</Label>
                  <Input
                    id="u-licence"
                    value={values.licenceType}
                    onChange={(e) => set("licenceType", e.target.value)}
                    placeholder="PPL(A)"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="u-medical">Medical expiry</Label>
                  <Input
                    id="u-medical"
                    type="date"
                    value={values.medicalExpiry}
                    onChange={(e) => set("medicalExpiry", e.target.value)}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-md border border-[var(--border)] p-2.5">
                <div>
                  <p className="text-xs font-medium">Cleared for solo</p>
                  <p className="mt-0.5 text-2xs text-[var(--muted-foreground)]">
                    Allows solo bookings with no instructor.
                  </p>
                </div>
                <Switch
                  checked={values.soloCleared}
                  onCheckedChange={(v) => set("soloCleared", v)}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="u-addr">Address</Label>
                  <Input
                    id="u-addr"
                    value={values.addressLine1}
                    onChange={(e) => set("addressLine1", e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="u-post">Postcode</Label>
                  <Input
                    id="u-post"
                    value={values.postcode}
                    onChange={(e) => set("postcode", e.target.value)}
                  />
                </div>
              </div>
            </>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="u-notes">Notes</Label>
            <Textarea
              id="u-notes"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
            />
          </div>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={
              saving ||
              !values.firstName ||
              !values.lastName ||
              !values.email ||
              (!initial && values.password.length < 8)
            }
          >
            {saving ? <Loader2 className="animate-spin" /> : null}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
