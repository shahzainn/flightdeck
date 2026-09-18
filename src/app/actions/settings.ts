"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import * as t from "@/db/schema";
import { canManageSettings, requireUser } from "@/lib/rbac";
import { getSettings } from "@/lib/queries";
import type { ActionResult } from "./bookings";

const schema = z.object({
  name: z.string().min(1).max(120),
  icaoCode: z.string().max(8).optional().nullable(),
  timezone: z.string().min(1).max(60),
  currency: z.enum(["GBP", "EUR", "USD", "AUD", "CAD"]),
  dayStartMinute: z.coerce.number().int().min(0).max(1439),
  dayEndMinute: z.coerce.number().int().min(1).max(1440),
  slotGranularity: z.coerce.number().int().refine((v) => [5, 10, 15, 30].includes(v), {
    message: "Granularity must be 5, 10, 15 or 30 minutes.",
  }),
  weekdaySessionMinutes: z.coerce.number().int().min(30).max(480),
  weekendSessionMinutes: z.coerce.number().int().min(30).max(480),
  maintenanceWarningHours: z.string(),
  requireBookingApproval: z.boolean(),
  vatRate: z.string(),
});

export async function saveSettings(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  if (!canManageSettings(user.role)) {
    return { ok: false, message: "You can't change school settings." };
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the settings.",
    };
  }
  const data = parsed.data;

  if (data.dayEndMinute <= data.dayStartMinute) {
    return { ok: false, message: "The day must end after it starts." };
  }

  // Validate the timezone before storing — an unknown zone would break every
  // slot calculation downstream.
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: data.timezone });
  } catch {
    return { ok: false, message: "That isn't a recognised timezone." };
  }

  const current = await getSettings();

  await db
    .update(t.schoolSettings)
    .set({
      name: data.name,
      icaoCode: data.icaoCode || null,
      timezone: data.timezone,
      currency: data.currency,
      dayStartMinute: data.dayStartMinute,
      dayEndMinute: data.dayEndMinute,
      slotGranularity: data.slotGranularity,
      weekdaySessionMinutes: data.weekdaySessionMinutes,
      weekendSessionMinutes: data.weekendSessionMinutes,
      maintenanceWarningHours: data.maintenanceWarningHours,
      requireBookingApproval: data.requireBookingApproval,
      vatRate: data.vatRate,
    })
    .where(eq(t.schoolSettings.id, current.id));

  revalidatePath("/settings");
  revalidatePath("/schedule");
  revalidatePath("/schedule/search");
  revalidatePath("/dashboard");
  return { ok: true, message: "Settings saved." };
}
