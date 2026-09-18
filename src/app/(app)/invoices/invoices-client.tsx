"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ChevronDown,
  Loader2,
  Plus,
  Receipt,
  Search,
  Send,
  Trash2,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Badge,
  Card,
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
import { MultiSelect } from "@/components/ui/multi-select";
import { cn, formatMoney } from "@/lib/utils";
import { formatISODate } from "@/lib/time";
import {
  createInvoice,
  deleteInvoice,
  getUninvoicedFlights,
  setInvoiceStatus,
  type UninvoicedFlight,
} from "@/app/actions/invoices";
import type { InvoiceStatus } from "@/db/schema";

type Line = {
  id: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
};

export type InvoiceRow = {
  id: string;
  number: string;
  studentId: string;
  studentName: string;
  amount: number;
  status: InvoiceStatus;
  issuedDate: string;
  dueDate: string;
  paidDate: string | null;
  notes: string | null;
  overdue: boolean;
  lines: Line[];
};

const STATUS_VARIANT: Record<
  InvoiceStatus,
  "default" | "accent" | "success" | "warning" | "danger"
> = {
  DRAFT: "default",
  SENT: "warning",
  PAID: "success",
  OVERDUE: "danger",
  VOID: "default",
};

export function InvoicesClient({
  invoices,
  students,
  canManage,
  currency,
}: {
  invoices: InvoiceRow[];
  students: { id: string; name: string }[];
  canManage: boolean;
  currency: string;
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState<string[]>([]);
  const [expanded, setExpanded] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return invoices.filter((invoice) => {
      if (statusFilter.length > 0 && !statusFilter.includes(invoice.status)) {
        return false;
      }
      if (!q) return true;
      return (
        invoice.number.toLowerCase().includes(q) ||
        invoice.studentName.toLowerCase().includes(q)
      );
    });
  }, [invoices, query, statusFilter]);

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
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] p-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-[var(--muted-foreground)]" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search invoices…"
            className="pl-8"
          />
        </div>
        <div className="w-36">
          <MultiSelect
            options={[
              { value: "DRAFT", label: "Draft" },
              { value: "SENT", label: "Sent" },
              { value: "PAID", label: "Paid" },
              { value: "OVERDUE", label: "Overdue" },
              { value: "VOID", label: "Void" },
            ]}
            selected={statusFilter}
            onChange={setStatusFilter}
            placeholder="All statuses"
          />
        </div>
        {canManage ? (
          <div className="ml-auto">
            <NewInvoiceDialog students={students} currency={currency} />
          </div>
        ) : null}
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={Receipt}
          title={invoices.length === 0 ? "No invoices yet" : "No matches"}
          description={
            invoices.length === 0
              ? canManage
                ? "Create an invoice from a student's completed flights."
                : "Invoices will appear here once they're raised."
              : "Try a different search or status filter."
          }
        />
      ) : (
        <div className="divide-y divide-[var(--border)]">
          {filtered.map((invoice) => {
            const isOpen = expanded === invoice.id;
            return (
              <div key={invoice.id}>
                <button
                  onClick={() => setExpanded(isOpen ? null : invoice.id)}
                  className="flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-left transition-colors hover:bg-[var(--surface)]"
                >
                  <ChevronDown
                    className={cn(
                      "size-3.5 shrink-0 text-[var(--muted-foreground)] transition-transform",
                      isOpen && "rotate-180",
                    )}
                  />
                  <span className="w-[92px] shrink-0 text-xs font-semibold tnum">
                    {invoice.number}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-medium">
                      {invoice.studentName}
                    </span>
                    <span className="block truncate text-2xs text-[var(--muted-foreground)]">
                      Issued {formatISODate(invoice.issuedDate, false)} · due{" "}
                      {formatISODate(invoice.dueDate, false)}
                      {invoice.paidDate
                        ? ` · paid ${formatISODate(invoice.paidDate, false)}`
                        : ""}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold tnum">
                    {formatMoney(invoice.amount, currency)}
                  </span>
                  <Badge
                    variant={
                      invoice.overdue
                        ? "danger"
                        : STATUS_VARIANT[invoice.status]
                    }
                  >
                    {invoice.overdue
                      ? "Overdue"
                      : invoice.status.charAt(0) +
                        invoice.status.slice(1).toLowerCase()}
                  </Badge>
                </button>

                {isOpen ? (
                  <div className="border-t border-[var(--border)] bg-[var(--surface)] px-4 py-3">
                    <div className="overflow-hidden rounded-md border border-[var(--border)] bg-[var(--surface-raised)]">
                      {invoice.lines.map((line, index) => (
                        <div
                          key={line.id}
                          className={cn(
                            "flex items-center gap-3 px-3 py-2",
                            index > 0 && "border-t border-[var(--border)]",
                          )}
                        >
                          <span className="min-w-0 flex-1 truncate text-xs">
                            {line.description}
                          </span>
                          <span className="shrink-0 text-2xs text-[var(--muted-foreground)] tnum">
                            {line.quantity.toFixed(2)} ×{" "}
                            {formatMoney(line.unitPrice, currency)}
                          </span>
                          <span className="w-20 shrink-0 text-right text-xs font-medium tnum">
                            {formatMoney(line.total, currency)}
                          </span>
                        </div>
                      ))}
                      <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                        <span className="text-xs font-medium">Total</span>
                        <span className="text-sm font-semibold tnum">
                          {formatMoney(invoice.amount, currency)}
                        </span>
                      </div>
                    </div>

                    {invoice.notes ? (
                      <p className="mt-2 text-2xs text-[var(--muted-foreground)]">
                        {invoice.notes}
                      </p>
                    ) : null}

                    {canManage ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {invoice.status === "DRAFT" ? (
                          <Button
                            size="sm"
                            disabled={busy !== null}
                            onClick={() =>
                              act(`send-${invoice.id}`, () =>
                                setInvoiceStatus({
                                  invoiceId: invoice.id,
                                  status: "SENT",
                                }),
                              )
                            }
                          >
                            {busy === `send-${invoice.id}` ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Send />
                            )}
                            Mark as sent
                          </Button>
                        ) : null}

                        {invoice.status !== "PAID" &&
                        invoice.status !== "VOID" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() =>
                              act(`paid-${invoice.id}`, () =>
                                setInvoiceStatus({
                                  invoiceId: invoice.id,
                                  status: "PAID",
                                }),
                              )
                            }
                          >
                            {busy === `paid-${invoice.id}` ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Check />
                            )}
                            Mark as paid
                          </Button>
                        ) : null}

                        {invoice.status !== "VOID" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busy !== null}
                            onClick={() =>
                              act(`void-${invoice.id}`, () =>
                                setInvoiceStatus({
                                  invoiceId: invoice.id,
                                  status: "VOID",
                                }),
                              )
                            }
                          >
                            Void
                          </Button>
                        ) : null}

                        {invoice.status !== "PAID" ? (
                          <Button
                            size="sm"
                            variant="dangerOutline"
                            disabled={busy !== null}
                            onClick={() =>
                              act(`del-${invoice.id}`, () =>
                                deleteInvoice(invoice.id),
                              )
                            }
                          >
                            {busy === `del-${invoice.id}` ? (
                              <Loader2 className="animate-spin" />
                            ) : (
                              <Trash2 />
                            )}
                            Delete
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}

/* ----------------------------- New invoice -------------------------------- */

function NewInvoiceDialog({
  students,
  currency,
}: {
  students: { id: string; name: string }[];
  currency: string;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [studentId, setStudentId] = React.useState("");
  const [flights, setFlights] = React.useState<UninvoicedFlight[]>([]);
  const [selected, setSelected] = React.useState<string[]>([]);
  const [loading, setLoading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [dueInDays, setDueInDays] = React.useState(14);

  React.useEffect(() => {
    if (!open) {
      setStudentId("");
      setFlights([]);
      setSelected([]);
    }
  }, [open]);

  React.useEffect(() => {
    if (!studentId) {
      setFlights([]);
      setSelected([]);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getUninvoicedFlights(studentId)
      .then((rows) => {
        if (cancelled) return;
        setFlights(rows);
        setSelected(rows.map((r) => r.bookingId));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const total = flights
    .filter((f) => selected.includes(f.bookingId))
    .reduce((s, f) => s + f.total, 0);

  const submit = async () => {
    setSaving(true);
    try {
      const result = await createInvoice({
        studentId,
        bookingIds: selected,
        dueInDays,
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
          <Plus />
          New invoice
        </Button>
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>New invoice</DialogTitle>
          <DialogDescription>
            Built from completed flights that haven&apos;t been billed yet.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="inv-student">Student</Label>
              <Select value={studentId} onValueChange={setStudentId}>
                <SelectTrigger id="inv-student">
                  <SelectValue placeholder="Select a student">
                    {students.find((s) => s.id === studentId)?.name}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {students.map((s) => (
                    <SelectItem key={s.id} value={s.id}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-due">Payment terms</Label>
              <Select
                value={String(dueInDays)}
                onValueChange={(v) => setDueInDays(Number(v))}
              >
                <SelectTrigger id="inv-due">
                  <SelectValue>
                    {dueInDays === 0 ? "Due on receipt" : `${dueInDays} days`}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">Due on receipt</SelectItem>
                  <SelectItem value="7">7 days</SelectItem>
                  <SelectItem value="14">14 days</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {loading ? (
            <div className="flex h-24 items-center justify-center">
              <Loader2 className="size-4 animate-spin text-[var(--muted-foreground)]" />
            </div>
          ) : !studentId ? (
            <p className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--muted-foreground)]">
              Pick a student to see their unbilled flights.
            </p>
          ) : flights.length === 0 ? (
            <p className="rounded-md border border-[var(--border)] bg-[var(--surface)] p-3 text-xs text-[var(--muted-foreground)]">
              Every completed flight for this student has already been invoiced.
            </p>
          ) : (
            <div className="overflow-hidden rounded-md border border-[var(--border)]">
              {flights.map((flight, index) => {
                const checked = selected.includes(flight.bookingId);
                return (
                  <label
                    key={flight.bookingId}
                    className={cn(
                      "flex cursor-pointer items-center gap-2.5 px-3 py-2 transition-colors hover:bg-[var(--surface)]",
                      index > 0 && "border-t border-[var(--border)]",
                    )}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() =>
                        setSelected((prev) =>
                          checked
                            ? prev.filter((id) => id !== flight.bookingId)
                            : [...prev, flight.bookingId],
                        )
                      }
                      className="size-3.5 shrink-0 accent-[var(--accent)]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-medium">
                        {flight.description}
                      </span>
                      <span className="block text-2xs text-[var(--muted-foreground)]">
                        {formatISODate(flight.date, false)} ·{" "}
                        {flight.hours.toFixed(1)}h ×{" "}
                        {formatMoney(flight.aircraftRate, currency)}
                        {flight.instructorTotal > 0
                          ? ` + instructor ${formatMoney(flight.instructorTotal, currency)}`
                          : ""}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs font-medium tnum">
                      {formatMoney(flight.total, currency)}
                    </span>
                  </label>
                );
              })}

              <div className="flex items-center justify-between border-t border-[var(--border)] bg-[var(--surface)] px-3 py-2">
                <span className="text-xs font-medium">
                  {selected.length} flight{selected.length === 1 ? "" : "s"}
                </span>
                <span className="text-sm font-semibold tnum">
                  {formatMoney(total, currency)}
                </span>
              </div>
            </div>
          )}
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={saving || selected.length === 0 || !studentId}
          >
            {saving ? <Loader2 className="animate-spin" /> : null}
            Create invoice
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
