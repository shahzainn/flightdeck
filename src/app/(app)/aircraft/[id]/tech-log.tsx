"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Check,
  ClipboardList,
  Loader2,
  Plus,
  Trash2,
  Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  Input,
  Label,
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
import { formatISODate } from "@/lib/time";
import {
  createAircraftBlock,
  createMaintenanceLog,
  deleteAircraftBlock,
  resolveMaintenanceLog,
  setAircraftStatus,
} from "@/app/actions/maintenance";
import { localToISO } from "@/components/schedule/booking-dialogs";
import type { AircraftStatus, MaintenanceKind } from "@/db/schema";

type LogEntry = {
  id: string;
  kind: MaintenanceKind;
  description: string;
  hoursAtService: string | null;
  date: string;
  resolved: boolean;
  groundsAircraft: boolean;
  mechanicName: string | null;
};

type Block = {
  id: string;
  reason: string;
  startsAt: string;
  endsAt: string;
  label: string;
};

const KIND_LABELS: Record<MaintenanceKind, string> = {
  DEFECT: "Defect",
  REPAIR: "Repair",
  INSPECTION: "Inspection",
  SCHEDULED_CHECK: "Scheduled check",
  OIL_CHANGE: "Oil change",
};

export function TechLog({
  aircraftId,
  aircraftStatus,
  currentHours,
  canEdit,
  logs,
  blocks,
  todayISO,
  timezone,
}: {
  aircraftId: string;
  aircraftStatus: AircraftStatus;
  currentHours: string;
  canEdit: boolean;
  logs: LogEntry[];
  blocks: Block[];
  todayISO: string;
  timezone: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);

  const act = async (
    key: string,
    fn: () => Promise<{ ok: boolean; message: string }>,
  ) => {
    setBusy(key);
    try {
      const result = await fn();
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
        <div>
          <CardTitle>Tech log</CardTitle>
          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            {logs.length} entr{logs.length === 1 ? "y" : "ies"}
          </p>
        </div>
        {canEdit ? (
          <div className="flex gap-1.5">
            <BlockDialog
              aircraftId={aircraftId}
              todayISO={todayISO}
              timezone={timezone}
            />
            <LogDialog
              aircraftId={aircraftId}
              currentHours={currentHours}
              todayISO={todayISO}
            />
          </div>
        ) : null}
      </CardHeader>

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] px-4 py-2">
          <span className="text-xs text-[var(--muted-foreground)]">
            Aircraft status
          </span>
          <div className="flex gap-1">
            {(["AIRWORTHY", "MAINTENANCE", "GROUNDED"] as const).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={aircraftStatus === s ? "default" : "outline"}
                disabled={busy !== null}
                onClick={() =>
                  act(`status-${s}`, () =>
                    setAircraftStatus({ aircraftId, status: s }),
                  )
                }
              >
                {busy === `status-${s}` ? (
                  <Loader2 className="animate-spin" />
                ) : null}
                {s === "AIRWORTHY"
                  ? "Serviceable"
                  : s === "MAINTENANCE"
                    ? "Maintenance"
                    : "Grounded"}
              </Button>
            ))}
          </div>
        </div>
      ) : null}

      <Tabs defaultValue="log">
        <div className="px-4 pt-2">
          <TabsList>
            <TabsTrigger value="log">
              <ClipboardList className="size-3.5" />
              Entries
            </TabsTrigger>
            <TabsTrigger value="blocks">
              <Wrench className="size-3.5" />
              Scheduled downtime
              {blocks.length > 0 ? (
                <Badge variant="default">{blocks.length}</Badge>
              ) : null}
            </TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="log">
          {logs.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title="No entries yet"
              description="Defects, repairs and inspections all go here."
            />
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {logs.map((log) => (
                <div key={log.id} className="px-4 py-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Badge
                      variant={
                        !log.resolved
                          ? log.groundsAircraft
                            ? "danger"
                            : "warning"
                          : "default"
                      }
                    >
                      {KIND_LABELS[log.kind]}
                    </Badge>
                    {!log.resolved ? (
                      <Badge variant="warning">Open</Badge>
                    ) : null}
                    <span className="text-2xs text-[var(--muted-foreground)]">
                      {formatISODate(log.date)}
                    </span>
                    {log.hoursAtService ? (
                      <span className="text-2xs text-[var(--muted-foreground)] tnum">
                        · {Number(log.hoursAtService).toFixed(1)}h
                      </span>
                    ) : null}
                    {log.mechanicName ? (
                      <span className="text-2xs text-[var(--muted-foreground)]">
                        · {log.mechanicName}
                      </span>
                    ) : null}

                    {canEdit && !log.resolved ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="ml-auto"
                        disabled={busy !== null}
                        onClick={() =>
                          act(`resolve-${log.id}`, () =>
                            resolveMaintenanceLog(log.id),
                          )
                        }
                      >
                        {busy === `resolve-${log.id}` ? (
                          <Loader2 className="animate-spin" />
                        ) : (
                          <Check />
                        )}
                        Sign off
                      </Button>
                    ) : null}
                  </div>
                  <p className="mt-1.5 text-sm">{log.description}</p>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="blocks">
          {blocks.length === 0 ? (
            <EmptyState
              icon={Wrench}
              title="No downtime scheduled"
              description="Block out hangar slots so nobody can book over them."
            />
          ) : (
            <div className="divide-y divide-[var(--border)]">
              {blocks.map((block) => (
                <div
                  key={block.id}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <Wrench className="size-4 shrink-0 text-[var(--warning)]" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium">
                      {block.reason}
                    </p>
                    <p className="text-2xs text-[var(--muted-foreground)]">
                      {block.label}
                    </p>
                  </div>
                  {canEdit ? (
                    <Button
                      variant="ghost"
                      size="iconSm"
                      aria-label="Remove block"
                      disabled={busy !== null}
                      onClick={() =>
                        act(`del-${block.id}`, () =>
                          deleteAircraftBlock(block.id),
                        )
                      }
                    >
                      {busy === `del-${block.id}` ? (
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
        </TabsContent>
      </Tabs>
    </Card>
  );
}

/* ---------------------------------- Forms --------------------------------- */

function LogDialog({
  aircraftId,
  currentHours,
  todayISO,
}: {
  aircraftId: string;
  currentHours: string;
  todayISO: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [kind, setKind] = React.useState<MaintenanceKind>("DEFECT");
  const [description, setDescription] = React.useState("");
  const [hours, setHours] = React.useState(currentHours);
  const [date, setDate] = React.useState(todayISO);
  const [grounds, setGrounds] = React.useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await createMaintenanceLog({
        aircraftId,
        kind,
        description,
        hoursAtService: hours,
        date,
        groundsAircraft: grounds,
      });
      if (result.ok) {
        toast.success(result.message);
        setOpen(false);
        setDescription("");
        setGrounds(false);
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
          <Plus />
          Add entry
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New tech log entry</DialogTitle>
          <DialogDescription>
            Recorded against the airframe hours at the time of service.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="ml-kind">Type</Label>
              <Select
                value={kind}
                onValueChange={(v) => setKind(v as MaintenanceKind)}
              >
                <SelectTrigger id="ml-kind">
                  <SelectValue>{KIND_LABELS[kind]}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(KIND_LABELS) as MaintenanceKind[]).map((k) => (
                    <SelectItem key={k} value={k}>
                      {KIND_LABELS[k]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ml-date">Date</Label>
              <Input
                id="ml-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ml-hours">Airframe hours at service</Label>
            <Input
              id="ml-hours"
              type="number"
              step="0.1"
              inputMode="decimal"
              value={hours}
              onChange={(e) => setHours(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ml-desc">Description</Label>
            <Textarea
              id="ml-desc"
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What was found, what was done, what's outstanding"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--surface)] p-2.5">
            <input
              type="checkbox"
              checked={grounds}
              onChange={(e) => setGrounds(e.target.checked)}
              className="mt-0.5 size-3.5 accent-[var(--danger)]"
            />
            <span>
              <span className="block text-xs font-medium">
                This grounds the aircraft
              </span>
              <span className="mt-0.5 block text-2xs text-[var(--muted-foreground)]">
                It comes out of service immediately and cannot be booked until
                the entry is signed off.
              </span>
            </span>
          </label>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || description.length < 3}>
            {saving ? <Loader2 className="animate-spin" /> : null}
            Save entry
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BlockDialog({
  aircraftId,
  todayISO,
  timezone,
}: {
  aircraftId: string;
  todayISO: string;
  timezone: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [from, setFrom] = React.useState(todayISO);
  const [to, setTo] = React.useState(todayISO);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await createAircraftBlock({
        aircraftId,
        // Block the whole working day at each end.
        startsAt: localToISO(from, 0, timezone),
        endsAt: localToISO(to, 24 * 60, timezone),
        reason,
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
          <Wrench />
          Block out
        </Button>
      </DialogTrigger>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Block out the aircraft</DialogTitle>
          <DialogDescription>
            Nothing can be booked against it for this window.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="blk-from">From</Label>
              <Input
                id="blk-from"
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="blk-to">To</Label>
              <Input
                id="blk-to"
                type="date"
                value={to}
                min={from}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="blk-reason">Reason</Label>
            <Input
              id="blk-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="50hr check"
            />
          </div>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={saving || reason.length < 2}>
            {saving ? <Loader2 className="animate-spin" /> : null}
            Block out
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
