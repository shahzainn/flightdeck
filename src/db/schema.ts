import {
  pgTable,
  text,
  integer,
  timestamp,
  boolean,
  numeric,
  date,
  uuid,
  pgEnum,
  index,
  uniqueIndex,
} from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

/* -------------------------------------------------------------------------- */
/*                                   Enums                                    */
/* -------------------------------------------------------------------------- */

export const userRole = pgEnum("user_role", [
  "OWNER",
  "ADMIN",
  "INSTRUCTOR",
  "STUDENT",
  "MECHANIC",
]);

export const aircraftStatus = pgEnum("aircraft_status", [
  "AIRWORTHY",
  "MAINTENANCE",
  "GROUNDED",
]);

export const bookingStatus = pgEnum("booking_status", [
  "REQUESTED",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "DENIED",
]);

export const flightType = pgEnum("flight_type", [
  "TRAINING",
  "SOLO",
  "CHECKRIDE",
  "TRIAL",
  "HIRE",
  "MAINTENANCE",
]);

export const maintenanceKind = pgEnum("maintenance_kind", [
  "DEFECT",
  "REPAIR",
  "INSPECTION",
  "SCHEDULED_CHECK",
  "OIL_CHANGE",
]);

export const invoiceStatus = pgEnum("invoice_status", [
  "DRAFT",
  "SENT",
  "PAID",
  "OVERDUE",
  "VOID",
]);

export const unavailabilityKind = pgEnum("unavailability_kind", [
  "HOLIDAY",
  "SICK",
  "GROUND_DUTY",
  "OTHER",
]);

/* -------------------------------------------------------------------------- */
/*                                   Users                                    */
/* -------------------------------------------------------------------------- */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
    role: userRole("role").notNull().default("STUDENT"),
    phone: text("phone"),
    active: boolean("active").notNull().default(true),

    // Instructor-specific
    instructorRatings: text("instructor_ratings"), // e.g. "FI(A), IR(A), CRI"

    // Student-specific
    licenceType: text("licence_type"), // e.g. "PPL(A)", "LAPL(A)"
    medicalExpiry: date("medical_expiry"),
    soloCleared: boolean("solo_cleared").notNull().default(false),
    accountBalance: numeric("account_balance", { precision: 10, scale: 2 })
      .notNull()
      .default("0"),

    // Billing / contact
    addressLine1: text("address_line1"),
    addressLine2: text("address_line2"),
    city: text("city"),
    postcode: text("postcode"),
    notes: text("notes"),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("users_email_idx").on(t.email),
    index("users_role_idx").on(t.role),
  ],
);

/* -------------------------------------------------------------------------- */
/*                                  Aircraft                                  */
/* -------------------------------------------------------------------------- */

export const aircraft = pgTable(
  "aircraft",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    tailNumber: text("tail_number").notNull(),
    type: text("type").notNull(), // "Cessna 172S"
    typeCode: text("type_code").notNull(), // "C172" — used for type-level filtering
    seats: integer("seats").notNull().default(4),
    status: aircraftStatus("status").notNull().default("AIRWORTHY"),

    // Airframe / engine hours (decimal hours, e.g. 3421.4)
    totalHours: numeric("total_hours", { precision: 10, scale: 1 })
      .notNull()
      .default("0"),

    // The airframe hour reading at which the next scheduled check falls due.
    maintenanceDueAt: numeric("maintenance_due_at", { precision: 10, scale: 1 }),
    maintenanceDueDate: date("maintenance_due_date"), // calendar-limited items (ARC, annual)
    nextCheckLabel: text("next_check_label"), // "50hr Check", "100hr / Annual"

    hourlyRate: numeric("hourly_rate", { precision: 10, scale: 2 })
      .notNull()
      .default("0"),
    notes: text("notes"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("aircraft_tail_idx").on(t.tailNumber),
    index("aircraft_type_idx").on(t.typeCode),
  ],
);

/* -------------------------------------------------------------------------- */
/*                                  Bookings                                  */
/* -------------------------------------------------------------------------- */

export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    aircraftId: uuid("aircraft_id")
      .notNull()
      .references(() => aircraft.id, { onDelete: "cascade" }),
    instructorId: uuid("instructor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    studentId: uuid("student_id").references(() => users.id, {
      onDelete: "set null",
    }),

    // Total session envelope — includes briefing and debriefing.
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),

    // Billable airborne time inside the session envelope.
    flightMinutes: integer("flight_minutes").notNull().default(60),

    status: bookingStatus("status").notNull().default("REQUESTED"),
    flightType: flightType("flight_type").notNull().default("TRAINING"),
    lessonName: text("lesson_name"), // "Ex.12 — Circuits"
    notes: text("notes"),

    // Populated on completion; drives billing and airframe hours.
    hobbsStart: numeric("hobbs_start", { precision: 10, scale: 1 }),
    hobbsEnd: numeric("hobbs_end", { precision: 10, scale: 1 }),

    requestedById: uuid("requested_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    decidedById: uuid("decided_by_id").references(() => users.id, {
      onDelete: "set null",
    }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    decisionNote: text("decision_note"),

    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("bookings_aircraft_time_idx").on(t.aircraftId, t.startTime),
    index("bookings_instructor_time_idx").on(t.instructorId, t.startTime),
    index("bookings_student_idx").on(t.studentId),
    index("bookings_status_idx").on(t.status),
  ],
);

/* -------------------------------------------------------------------------- */
/*                             Maintenance records                            */
/* -------------------------------------------------------------------------- */

export const maintenanceLogs = pgTable(
  "maintenance_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    aircraftId: uuid("aircraft_id")
      .notNull()
      .references(() => aircraft.id, { onDelete: "cascade" }),
    kind: maintenanceKind("kind").notNull().default("DEFECT"),
    description: text("description").notNull(),
    hoursAtService: numeric("hours_at_service", { precision: 10, scale: 1 }),
    date: date("date").notNull(),
    mechanicId: uuid("mechanic_id").references(() => users.id, {
      onDelete: "set null",
    }),
    resolved: boolean("resolved").notNull().default(false),
    groundsAircraft: boolean("grounds_aircraft").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("maint_aircraft_idx").on(t.aircraftId, t.date)],
);

/**
 * Explicit windows where an aircraft is off-line (in the hangar, away on a
 * trip, at an avionics shop). Blocks the timeline the same way a booking does.
 */
export const aircraftBlocks = pgTable(
  "aircraft_blocks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    aircraftId: uuid("aircraft_id")
      .notNull()
      .references(() => aircraft.id, { onDelete: "cascade" }),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    reason: text("reason").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("acft_block_idx").on(t.aircraftId, t.startTime)],
);

/* -------------------------------------------------------------------------- */
/*                           Instructor availability                          */
/* -------------------------------------------------------------------------- */

/** Recurring weekly working pattern. dayOfWeek: 0 = Sunday … 6 = Saturday. */
export const instructorAvailability = pgTable(
  "instructor_availability",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instructorId: uuid("instructor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    dayOfWeek: integer("day_of_week").notNull(),
    startMinute: integer("start_minute").notNull(), // minutes from local midnight
    endMinute: integer("end_minute").notNull(),
  },
  (t) => [index("instr_avail_idx").on(t.instructorId, t.dayOfWeek)],
);

/** One-off unavailability — holidays, sickness, ground school, exams. */
export const instructorUnavailability = pgTable(
  "instructor_unavailability",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    instructorId: uuid("instructor_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startTime: timestamp("start_time", { withTimezone: true }).notNull(),
    endTime: timestamp("end_time", { withTimezone: true }).notNull(),
    kind: unavailabilityKind("kind").notNull().default("OTHER"),
    reason: text("reason"),
  },
  (t) => [index("instr_unavail_idx").on(t.instructorId, t.startTime)],
);

/* -------------------------------------------------------------------------- */
/*                                  Invoices                                  */
/* -------------------------------------------------------------------------- */

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    number: text("number").notNull(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
    status: invoiceStatus("status").notNull().default("DRAFT"),
    issuedDate: date("issued_date").notNull(),
    dueDate: date("due_date").notNull(),
    paidDate: date("paid_date"),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("invoice_number_idx").on(t.number),
    index("invoice_student_idx").on(t.studentId),
  ],
);

export const invoiceLines = pgTable(
  "invoice_lines",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id, { onDelete: "cascade" }),
    bookingId: uuid("booking_id").references(() => bookings.id, {
      onDelete: "set null",
    }),
    description: text("description").notNull(),
    quantity: numeric("quantity", { precision: 10, scale: 2 })
      .notNull()
      .default("1"),
    unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
    total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  },
  (t) => [index("invoice_line_idx").on(t.invoiceId)],
);

/* -------------------------------------------------------------------------- */
/*                            Training progress                               */
/* -------------------------------------------------------------------------- */

export const syllabusExercises = pgTable("syllabus_exercises", {
  id: uuid("id").primaryKey().defaultRandom(),
  code: text("code").notNull(), // "Ex.12"
  name: text("name").notNull(), // "Take-off and Climb to Downwind"
  order: integer("order").notNull(),
});

export const studentProgress = pgTable(
  "student_progress",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    studentId: uuid("student_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    exerciseId: uuid("exercise_id")
      .notNull()
      .references(() => syllabusExercises.id, { onDelete: "cascade" }),
    completed: boolean("completed").notNull().default(false),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    instructorId: uuid("instructor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    note: text("note"),
  },
  (t) => [uniqueIndex("progress_unique_idx").on(t.studentId, t.exerciseId)],
);

/* -------------------------------------------------------------------------- */
/*                              School settings                               */
/* -------------------------------------------------------------------------- */

/**
 * Single-row table holding the school's operating configuration. The session
 * templates encode the convention surfaced in domain research: a one-hour
 * flight occupies a two-hour weekday slot but only ninety minutes at weekends.
 */
export const schoolSettings = pgTable("school_settings", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().default("Flight School"),
  icaoCode: text("icao_code"),
  timezone: text("timezone").notNull().default("Europe/London"),
  currency: text("currency").notNull().default("GBP"),

  dayStartMinute: integer("day_start_minute").notNull().default(480), // 08:00
  dayEndMinute: integer("day_end_minute").notNull().default(1200), // 20:00
  slotGranularity: integer("slot_granularity").notNull().default(15),

  // Total session envelope for a 60-minute flight.
  weekdaySessionMinutes: integer("weekday_session_minutes")
    .notNull()
    .default(120),
  weekendSessionMinutes: integer("weekend_session_minutes")
    .notNull()
    .default(90),

  // Warn when an aircraft is within this many hours of its next check.
  maintenanceWarningHours: numeric("maintenance_warning_hours", {
    precision: 6,
    scale: 1,
  })
    .notNull()
    .default("10"),

  requireBookingApproval: boolean("require_booking_approval")
    .notNull()
    .default(true),
  vatRate: numeric("vat_rate", { precision: 5, scale: 2 })
    .notNull()
    .default("0"),
});

/* -------------------------------------------------------------------------- */
/*                                 Relations                                  */
/* -------------------------------------------------------------------------- */

export const usersRelations = relations(users, ({ many }) => ({
  bookingsAsStudent: many(bookings, { relationName: "student" }),
  bookingsAsInstructor: many(bookings, { relationName: "instructor" }),
  availability: many(instructorAvailability),
  unavailability: many(instructorUnavailability),
  invoices: many(invoices),
  progress: many(studentProgress),
}));

export const aircraftRelations = relations(aircraft, ({ many }) => ({
  bookings: many(bookings),
  maintenanceLogs: many(maintenanceLogs),
  blocks: many(aircraftBlocks),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  aircraft: one(aircraft, {
    fields: [bookings.aircraftId],
    references: [aircraft.id],
  }),
  instructor: one(users, {
    fields: [bookings.instructorId],
    references: [users.id],
    relationName: "instructor",
  }),
  student: one(users, {
    fields: [bookings.studentId],
    references: [users.id],
    relationName: "student",
  }),
}));

export const maintenanceLogsRelations = relations(
  maintenanceLogs,
  ({ one }) => ({
    aircraft: one(aircraft, {
      fields: [maintenanceLogs.aircraftId],
      references: [aircraft.id],
    }),
    mechanic: one(users, {
      fields: [maintenanceLogs.mechanicId],
      references: [users.id],
    }),
  }),
);

export const invoicesRelations = relations(invoices, ({ one, many }) => ({
  student: one(users, {
    fields: [invoices.studentId],
    references: [users.id],
  }),
  lines: many(invoiceLines),
}));

export const invoiceLinesRelations = relations(invoiceLines, ({ one }) => ({
  invoice: one(invoices, {
    fields: [invoiceLines.invoiceId],
    references: [invoices.id],
  }),
}));

export const studentProgressRelations = relations(
  studentProgress,
  ({ one }) => ({
    exercise: one(syllabusExercises, {
      fields: [studentProgress.exerciseId],
      references: [syllabusExercises.id],
    }),
    student: one(users, {
      fields: [studentProgress.studentId],
      references: [users.id],
    }),
  }),
);

/* -------------------------------------------------------------------------- */
/*                                   Types                                    */
/* -------------------------------------------------------------------------- */

export type User = typeof users.$inferSelect;
export type Aircraft = typeof aircraft.$inferSelect;
export type Booking = typeof bookings.$inferSelect;
export type MaintenanceLog = typeof maintenanceLogs.$inferSelect;
export type AircraftBlock = typeof aircraftBlocks.$inferSelect;
export type Invoice = typeof invoices.$inferSelect;
export type InvoiceLine = typeof invoiceLines.$inferSelect;
export type SchoolSettings = typeof schoolSettings.$inferSelect;
export type InstructorAvailability = typeof instructorAvailability.$inferSelect;
export type InstructorUnavailability =
  typeof instructorUnavailability.$inferSelect;
export type SyllabusExercise = typeof syllabusExercises.$inferSelect;
export type StudentProgress = typeof studentProgress.$inferSelect;
export type Role = (typeof userRole.enumValues)[number];
export type BookingStatus = (typeof bookingStatus.enumValues)[number];
export type AircraftStatus = (typeof aircraftStatus.enumValues)[number];
export type FlightType = (typeof flightType.enumValues)[number];
export type InvoiceStatus = (typeof invoiceStatus.enumValues)[number];
export type MaintenanceKind = (typeof maintenanceKind.enumValues)[number];
