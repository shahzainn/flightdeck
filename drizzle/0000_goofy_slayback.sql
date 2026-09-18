CREATE TYPE "public"."aircraft_status" AS ENUM('AIRWORTHY', 'MAINTENANCE', 'GROUNDED');--> statement-breakpoint
CREATE TYPE "public"."booking_status" AS ENUM('REQUESTED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'DENIED');--> statement-breakpoint
CREATE TYPE "public"."flight_type" AS ENUM('TRAINING', 'SOLO', 'CHECKRIDE', 'TRIAL', 'HIRE', 'MAINTENANCE');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('DRAFT', 'SENT', 'PAID', 'OVERDUE', 'VOID');--> statement-breakpoint
CREATE TYPE "public"."maintenance_kind" AS ENUM('DEFECT', 'REPAIR', 'INSPECTION', 'SCHEDULED_CHECK', 'OIL_CHANGE');--> statement-breakpoint
CREATE TYPE "public"."unavailability_kind" AS ENUM('HOLIDAY', 'SICK', 'GROUND_DUTY', 'OTHER');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('OWNER', 'ADMIN', 'INSTRUCTOR', 'STUDENT', 'MECHANIC');--> statement-breakpoint
CREATE TABLE "aircraft" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tail_number" text NOT NULL,
	"type" text NOT NULL,
	"type_code" text NOT NULL,
	"seats" integer DEFAULT 4 NOT NULL,
	"status" "aircraft_status" DEFAULT 'AIRWORTHY' NOT NULL,
	"total_hours" numeric(10, 1) DEFAULT '0' NOT NULL,
	"maintenance_due_at" numeric(10, 1),
	"maintenance_due_date" date,
	"next_check_label" text,
	"hourly_rate" numeric(10, 2) DEFAULT '0' NOT NULL,
	"notes" text,
	"active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "aircraft_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"aircraft_id" uuid NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "bookings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"aircraft_id" uuid NOT NULL,
	"instructor_id" uuid,
	"student_id" uuid,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"flight_minutes" integer DEFAULT 60 NOT NULL,
	"status" "booking_status" DEFAULT 'REQUESTED' NOT NULL,
	"flight_type" "flight_type" DEFAULT 'TRAINING' NOT NULL,
	"lesson_name" text,
	"notes" text,
	"hobbs_start" numeric(10, 1),
	"hobbs_end" numeric(10, 1),
	"requested_by_id" uuid,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"decision_note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instructor_availability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instructor_id" uuid NOT NULL,
	"day_of_week" integer NOT NULL,
	"start_minute" integer NOT NULL,
	"end_minute" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "instructor_unavailability" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"instructor_id" uuid NOT NULL,
	"start_time" timestamp with time zone NOT NULL,
	"end_time" timestamp with time zone NOT NULL,
	"kind" "unavailability_kind" DEFAULT 'OTHER' NOT NULL,
	"reason" text
);
--> statement-breakpoint
CREATE TABLE "invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"booking_id" uuid,
	"description" text NOT NULL,
	"quantity" numeric(10, 2) DEFAULT '1' NOT NULL,
	"unit_price" numeric(10, 2) NOT NULL,
	"total" numeric(10, 2) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"student_id" uuid NOT NULL,
	"amount" numeric(10, 2) NOT NULL,
	"status" "invoice_status" DEFAULT 'DRAFT' NOT NULL,
	"issued_date" date NOT NULL,
	"due_date" date NOT NULL,
	"paid_date" date,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "maintenance_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"aircraft_id" uuid NOT NULL,
	"kind" "maintenance_kind" DEFAULT 'DEFECT' NOT NULL,
	"description" text NOT NULL,
	"hours_at_service" numeric(10, 1),
	"date" date NOT NULL,
	"mechanic_id" uuid,
	"resolved" boolean DEFAULT false NOT NULL,
	"grounds_aircraft" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "school_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text DEFAULT 'Flight School' NOT NULL,
	"icao_code" text,
	"timezone" text DEFAULT 'Europe/London' NOT NULL,
	"currency" text DEFAULT 'GBP' NOT NULL,
	"day_start_minute" integer DEFAULT 480 NOT NULL,
	"day_end_minute" integer DEFAULT 1200 NOT NULL,
	"slot_granularity" integer DEFAULT 15 NOT NULL,
	"weekday_session_minutes" integer DEFAULT 120 NOT NULL,
	"weekend_session_minutes" integer DEFAULT 90 NOT NULL,
	"maintenance_warning_hours" numeric(6, 1) DEFAULT '10' NOT NULL,
	"require_booking_approval" boolean DEFAULT true NOT NULL,
	"vat_rate" numeric(5, 2) DEFAULT '0' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "student_progress" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"student_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"completed" boolean DEFAULT false NOT NULL,
	"completed_at" timestamp with time zone,
	"instructor_id" uuid,
	"note" text
);
--> statement-breakpoint
CREATE TABLE "syllabus_exercises" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"password_hash" text NOT NULL,
	"first_name" text NOT NULL,
	"last_name" text NOT NULL,
	"role" "user_role" DEFAULT 'STUDENT' NOT NULL,
	"phone" text,
	"active" boolean DEFAULT true NOT NULL,
	"instructor_ratings" text,
	"licence_type" text,
	"medical_expiry" date,
	"solo_cleared" boolean DEFAULT false NOT NULL,
	"account_balance" numeric(10, 2) DEFAULT '0' NOT NULL,
	"address_line1" text,
	"address_line2" text,
	"city" text,
	"postcode" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "aircraft_blocks" ADD CONSTRAINT "aircraft_blocks_aircraft_id_aircraft_id_fk" FOREIGN KEY ("aircraft_id") REFERENCES "public"."aircraft"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_aircraft_id_aircraft_id_fk" FOREIGN KEY ("aircraft_id") REFERENCES "public"."aircraft"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_instructor_id_users_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_requested_by_id_users_id_fk" FOREIGN KEY ("requested_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructor_availability" ADD CONSTRAINT "instructor_availability_instructor_id_users_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "instructor_unavailability" ADD CONSTRAINT "instructor_unavailability_instructor_id_users_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice_lines" ADD CONSTRAINT "invoice_lines_booking_id_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."bookings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_logs" ADD CONSTRAINT "maintenance_logs_aircraft_id_aircraft_id_fk" FOREIGN KEY ("aircraft_id") REFERENCES "public"."aircraft"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "maintenance_logs" ADD CONSTRAINT "maintenance_logs_mechanic_id_users_id_fk" FOREIGN KEY ("mechanic_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_student_id_users_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_exercise_id_syllabus_exercises_id_fk" FOREIGN KEY ("exercise_id") REFERENCES "public"."syllabus_exercises"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "student_progress" ADD CONSTRAINT "student_progress_instructor_id_users_id_fk" FOREIGN KEY ("instructor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "aircraft_tail_idx" ON "aircraft" USING btree ("tail_number");--> statement-breakpoint
CREATE INDEX "aircraft_type_idx" ON "aircraft" USING btree ("type_code");--> statement-breakpoint
CREATE INDEX "acft_block_idx" ON "aircraft_blocks" USING btree ("aircraft_id","start_time");--> statement-breakpoint
CREATE INDEX "bookings_aircraft_time_idx" ON "bookings" USING btree ("aircraft_id","start_time");--> statement-breakpoint
CREATE INDEX "bookings_instructor_time_idx" ON "bookings" USING btree ("instructor_id","start_time");--> statement-breakpoint
CREATE INDEX "bookings_student_idx" ON "bookings" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "bookings_status_idx" ON "bookings" USING btree ("status");--> statement-breakpoint
CREATE INDEX "instr_avail_idx" ON "instructor_availability" USING btree ("instructor_id","day_of_week");--> statement-breakpoint
CREATE INDEX "instr_unavail_idx" ON "instructor_unavailability" USING btree ("instructor_id","start_time");--> statement-breakpoint
CREATE INDEX "invoice_line_idx" ON "invoice_lines" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_number_idx" ON "invoices" USING btree ("number");--> statement-breakpoint
CREATE INDEX "invoice_student_idx" ON "invoices" USING btree ("student_id");--> statement-breakpoint
CREATE INDEX "maint_aircraft_idx" ON "maintenance_logs" USING btree ("aircraft_id","date");--> statement-breakpoint
CREATE UNIQUE INDEX "progress_unique_idx" ON "student_progress" USING btree ("student_id","exercise_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_idx" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role");