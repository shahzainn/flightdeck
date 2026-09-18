import { redirect } from "next/navigation";
import { asc } from "drizzle-orm";
import { db } from "@/db";
import * as t from "@/db/schema";
import { requireUser, canManageSettings } from "@/lib/rbac";
import { getSettings } from "@/lib/queries";
import { PageHeader } from "@/components/app-shell";
import { SettingsClient } from "./settings-client";

export const metadata = { title: "Settings" };
export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  const user = await requireUser();
  if (!canManageSettings(user.role)) redirect("/dashboard");

  const settings = await getSettings();
  const people = await db
    .select()
    .from(t.users)
    .orderBy(asc(t.users.role), asc(t.users.firstName));

  return (
    <div>
      <PageHeader
        title="Settings"
        description="School configuration, session templates and user accounts."
      />

      <div className="p-4 sm:p-6">
        <SettingsClient
          settings={{
            name: settings.name,
            icaoCode: settings.icaoCode ?? "",
            timezone: settings.timezone,
            currency: settings.currency,
            dayStartMinute: settings.dayStartMinute,
            dayEndMinute: settings.dayEndMinute,
            slotGranularity: settings.slotGranularity,
            weekdaySessionMinutes: settings.weekdaySessionMinutes,
            weekendSessionMinutes: settings.weekendSessionMinutes,
            maintenanceWarningHours: settings.maintenanceWarningHours,
            requireBookingApproval: settings.requireBookingApproval,
            vatRate: settings.vatRate,
          }}
          people={people.map((p) => ({
            id: p.id,
            name: `${p.firstName} ${p.lastName}`,
            firstName: p.firstName,
            lastName: p.lastName,
            email: p.email,
            role: p.role,
            phone: p.phone,
            active: p.active,
            licenceType: p.licenceType,
            instructorRatings: p.instructorRatings,
            medicalExpiry: p.medicalExpiry,
            soloCleared: p.soloCleared,
            addressLine1: p.addressLine1,
            city: p.city,
            postcode: p.postcode,
            notes: p.notes,
          }))}
          currentUserId={user.id}
          currentUserRole={user.role}
        />
      </div>
    </div>
  );
}
