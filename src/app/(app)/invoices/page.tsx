import { desc, eq, inArray } from "drizzle-orm";
import { CircleDollarSign, Receipt, TrendingUp, AlertTriangle } from "lucide-react";
import { db } from "@/db";
import * as t from "@/db/schema";
import { requireUser, canManageBilling } from "@/lib/rbac";
import { getSettings, getStudents } from "@/lib/queries";
import { isoDateInZone } from "@/lib/time";
import { formatMoney, num } from "@/lib/utils";
import { PageHeader } from "@/components/app-shell";
import { Stat } from "@/components/ui/primitives";
import { InvoicesClient } from "./invoices-client";

export const metadata = { title: "Invoices" };
export const dynamic = "force-dynamic";

export default async function InvoicesPage() {
  const user = await requireUser();
  const settings = await getSettings();
  const todayISO = isoDateInZone(new Date(), settings.timezone);
  const canManage = canManageBilling(user.role);

  // Students only ever see their own invoices.
  const rows = await db
    .select()
    .from(t.invoices)
    .where(canManage ? undefined : eq(t.invoices.studentId, user.id))
    .orderBy(desc(t.invoices.issuedDate));

  const ids = rows.map((r) => r.id);
  const lines = ids.length
    ? await db
        .select()
        .from(t.invoiceLines)
        .where(inArray(t.invoiceLines.invoiceId, ids))
    : [];

  const people = await db.select().from(t.users);
  const nameOf = new Map(
    people.map((p) => [p.id, `${p.firstName} ${p.lastName}`]),
  );

  const students = canManage ? await getStudents() : [];

  const invoices = rows.map((invoice) => ({
    id: invoice.id,
    number: invoice.number,
    studentId: invoice.studentId,
    studentName: nameOf.get(invoice.studentId) ?? "Unknown",
    amount: num(invoice.amount),
    status: invoice.status,
    issuedDate: invoice.issuedDate,
    dueDate: invoice.dueDate,
    paidDate: invoice.paidDate,
    notes: invoice.notes,
    overdue:
      (invoice.status === "SENT" || invoice.status === "OVERDUE") &&
      invoice.dueDate < todayISO,
    lines: lines
      .filter((l) => l.invoiceId === invoice.id)
      .map((l) => ({
        id: l.id,
        description: l.description,
        quantity: num(l.quantity),
        unitPrice: num(l.unitPrice),
        total: num(l.total),
      })),
  }));

  const totalInvoiced = invoices.reduce(
    (s, i) => (i.status === "VOID" ? s : s + i.amount),
    0,
  );
  const paid = invoices
    .filter((i) => i.status === "PAID")
    .reduce((s, i) => s + i.amount, 0);
  const outstanding = invoices
    .filter((i) => i.status === "SENT" || i.status === "OVERDUE")
    .reduce((s, i) => s + i.amount, 0);
  const overdue = invoices
    .filter((i) => i.overdue)
    .reduce((s, i) => s + i.amount, 0);

  return (
    <div>
      <PageHeader
        title="Invoices"
        description={
          canManage
            ? `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} · ${formatMoney(outstanding, settings.currency)} outstanding`
            : "Your billing history"
        }
      />

      <div className="space-y-4 p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Stat
            label="Total invoiced"
            value={formatMoney(totalInvoiced, settings.currency)}
            icon={Receipt}
          />
          <Stat
            label="Paid"
            value={formatMoney(paid, settings.currency)}
            icon={CircleDollarSign}
            tone="success"
          />
          <Stat
            label="Outstanding"
            value={formatMoney(outstanding, settings.currency)}
            icon={TrendingUp}
            tone={outstanding > 0 ? "warning" : "default"}
          />
          <Stat
            label="Overdue"
            value={formatMoney(overdue, settings.currency)}
            icon={AlertTriangle}
            tone={overdue > 0 ? "danger" : "default"}
          />
        </div>

        <InvoicesClient
          invoices={invoices}
          students={students.map((s) => ({
            id: s.id,
            name: `${s.firstName} ${s.lastName}`,
          }))}
          canManage={canManage}
          currency={settings.currency}
        />
      </div>
    </div>
  );
}
