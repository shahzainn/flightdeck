# Flightdeck

A flight school operating system — scheduling, aircraft and maintenance,
student records, and billing in one place.

The pitch, in one line: **you declare your constraints once and get every
workable slot back, ranked** — instead of scrolling a calendar page by page
until you spot a gap.

---

## Running it

```bash
npm install && npm run setup && npm run dev
```

Then open http://localhost:3000.

`npm run setup` creates the schema and loads the demo dataset. No database to
install, no Docker, no connection string — see [Database](#database) below.

### Demo accounts

Every account uses the password `demo1234`. The login screen lists them and
fills the form when you click one.

| Email | Role | What they see |
| --- | --- | --- |
| `owner@wycombeair.co.uk` | Owner | Everything, including settings and billing |
| `admin@wycombeair.co.uk` | Administrator | Everything |
| `mike@wycombeair.co.uk` | Instructor | Own roster, assigned students, own availability |
| `sarah@wycombeair.co.uk` | Instructor | As above (part-time pattern) |
| `engineering@wycombeair.co.uk` | Engineer | Fleet and tech log only |
| `alex@example.com` | Student | Own record, own bookings, availability without other people's names |

Other students: `priya@`, `tom@`, `hannah@`, `callum@example.com`.

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and serve |
| `npm run setup` | `db:push` + `db:seed` |
| `npm run db:push` | Apply the SQL migrations |
| `npm run db:seed` | Reset and reload the demo dataset |
| `npm run verify` | Assert the availability engine's invariants against the seeded data |
| `npm run typecheck` | `tsc --noEmit` |

---

## Database

The schema is PostgreSQL, defined once in [`src/db/schema.ts`](src/db/schema.ts)
with Drizzle. Two drivers sit behind it and the application code never knows
which one is active:

- **`DATABASE_URL` empty** → [PGlite](https://pglite.dev), a real PostgreSQL 18
  engine compiled to WASM, persisted to `./.pgdata`. This is what makes the
  demo run with no setup.
- **`DATABASE_URL` set** → `node-postgres` against a real server. This is what
  you deploy.

Same DDL, same queries, same behaviour. The switch lives in
[`src/db/client.ts`](src/db/client.ts).

### Deploying to Vercel

Vercel's filesystem is read-only, so production needs a real Postgres —
Neon, Supabase, and Vercel Postgres all work.

1. Create a database and copy its connection string.
2. Set `DATABASE_URL` and `AUTH_SECRET` (`openssl rand -base64 32`) in the
   project's environment variables.
3. Deploy, then run `npm run db:push` locally with the production
   `DATABASE_URL` exported to create the schema. Add `npm run db:seed` if you
   want the demo data there too.

---

## The scheduling module

### Day timeline

`/schedule` is a horizontal timeline with **aircraft as the rows**, not
instructors — you pick the aeroplane first, then who's teaching in it.

- 08:00–20:00 by default, configurable per school
- 15-minute gridlines; every booking and every slot snaps to them
- Bookings render as blocks spanning their real duration; colour encodes status
  (confirmed / pending / completed)
- Maintenance blocks render underneath bookings in amber
- A red line marks the current time when you're looking at today
- The aircraft column stays pinned while the day scrolls
- A list view toggle stacks the same data vertically — quicker to read on a
  phone on the ramp

Click any empty stretch of a track to start a booking at that time.

### Find a slot

`/schedule/search` is the reason this exists. You set:

- **Aircraft** — specific tail numbers, or a whole type ("any PA-28")
- **Instructor** — any number of them, or "solo / hire only"
- **Days of the week** you can fly
- **Time of day** — presets or an explicit window
- **Date range** — up to a year
- **Airborne time**, with the session envelope derived from the school's
  templates

…and get back every slot that works, grouped by date and ranked.

Ranking favours, in order: soonest, then slots that **pack tightly against
existing bookings** (which is what actually raises fleet utilisation rather
than stranding dead gaps), then the order you listed your preferences in.

Each result offers **Book** and **View day** — the latter jumps to that date on
the timeline with the slot outlined, so you can eyeball the surrounding day
before committing.

A three-month search across the fleet returns in single-digit milliseconds; the
engine loads the range once and iterates in memory.

### Session templates

A one-hour lesson does not take one hour of aeroplane. Walk-round, brief and
debrief sit inside the booking, and most schools run a tighter turnaround at
weekends when demand is highest. Flightdeck encodes this directly:

| | Weekday | Weekend |
| --- | --- | --- |
| Session held for a 1-hour flight | 2h 00m | 1h 30m |

The overhead is treated as fixed, so a 90-minute flight takes 2h 30m on a
weekday rather than 3h. Both templates are editable in **Settings → Sessions**,
which shows worked examples as you change them.

### Booking workflow and conflicts

Students **request**; staff and instructors book directly. Requests appear on
the timeline as dashed amber blocks and in a queue on the dashboard, where they
can be approved or declined individually or in bulk.

Conflicts are checked twice: once while searching, and again against fresh rows
at the moment of writing — because a slot can be taken in the seconds between
choosing it and submitting. The check covers aircraft double-booking,
instructor double-booking, the student's own diary, maintenance blocks,
instructor time off, and the instructor's working pattern.

---

## Other modules

**Aircraft & maintenance** — fleet grid with live status; per-aircraft tech log
(defects, repairs, inspections, checks) with sign-off; scheduled downtime that
blocks the timeline; an entry can be marked as grounding, which takes the
aircraft out of service immediately.

*Maintenance forecasting* projects when each aircraft reaches its next check
using actual flying over the trailing four weeks, then counts **future
confirmed bookings against the hours remaining**. That's the case schools get
caught out by — the demo fleet includes G-CDFU with 13.3 hours already on the
books against 5.4 hours left before its 50-hour check.

**People & records** — student directory with hours, syllabus progress and
balances; a 20-exercise PPL(A) syllabus checklist an instructor can sign off;
flight log with Hobbs times; instructor weekly availability patterns plus
one-off time off for holidays, sickness and ground duty.

**Billing** — invoices built from completed-but-unbilled flights, priced from
the aircraft's hourly rate plus instructor time. A flight can only be billed
once. Statuses run draft → sent → paid, with overdue derived from the due date.

---

## Roles

| | Owner | Admin | Instructor | Student | Engineer |
| --- | :-: | :-: | :-: | :-: | :-: |
| See the full schedule | ● | ● | ● | availability only | ● |
| See other people's names | ● | ● | ● | — | ● |
| Book directly | ● | ● | ● | requests | — |
| Approve requests | ● | ● | ● | — | — |
| Student records | ● | ● | ● | own only | — |
| Tech log | ● | ● | — | — | ● |
| Invoices | ● | ● | — | own only | — |
| Settings & users | ● | ● | — | — | — |

Students see that a slot is taken and nothing more — no name, no lesson, no
instructor — while their own bookings show in full.

This is enforced **server-side, before the data is serialised**. Hiding names
at render time would still ship them in the RSC payload for anyone to read in
devtools, so other people's bookings are stripped of names, lessons, notes and
IDs in the page's data loader, and the student roster is never sent to a
student at all. Direct URL access is handled separately by redirects.

---

## Stack

Next.js 15 (App Router) · TypeScript · Tailwind CSS v4 · Radix primitives in the
shadcn/ui style · Drizzle ORM · PostgreSQL · NextAuth v5 with credentials and
JWT sessions · deployed on Vercel.

Design: Inter throughout, zinc neutrals rather than pure black and white, a
single indigo accent, 6px radii, hairline borders instead of decorative
shadows. Light by default with a dark toggle that also follows the OS.
Everything is built mobile-first — the timeline scrolls, the search collapses
to a criteria sheet, and the schedule has a stacked list view.

### Layout

```
src/
  app/
    (app)/            authenticated routes — dashboard, schedule, aircraft,
                      students, instructors, invoices, settings
    actions/          server actions (bookings, search, maintenance, people,
                      invoices, settings, auth)
    login/
  components/
    schedule/         timeline, agenda, booking dialogs
    ui/               primitives — presentational vs. interactive are split so
                      pages can pass icon components across the RSC boundary
  db/                 schema, driver selection
  lib/
    availability.ts   the slot-finding engine and conflict validation
    time.ts           timezone-correct helpers (DST-safe, no date library)
    queries.ts        data loading and aggregates
    rbac.ts           role checks and route guards
scripts/              push, seed, verify
```

The engine in `src/lib/availability.ts` is pure and synchronous — callers load
the data, hand it over, and get slots back. `npm run verify` exercises it
against the seeded database and asserts the invariants that matter: no result
ever collides with an existing booking, falls outside an instructor's working
pattern, lands in a maintenance window or a holiday, or violates the stated
constraints — plus that 09:00 stays 09:00 across a DST boundary.

---

## Known limits

Scoped out of this build, in rough priority order:

- **Email and notifications.** Approvals, reminders and invoice delivery all
  happen in-app; nothing is sent.
- **Payments.** Invoices track status but there's no payment provider.
- **Recurring bookings.** Each booking is created individually.
- **Weather-aware forecasting.** The maintenance projection uses historical
  flying and confirmed bookings. Folding in a weather forecast — the idea
  raised in the original discussion — would sharpen it, but a projection that
  can't be trusted is worse than a plain one, so it's left out until it can be
  validated against real data.
- **Audit trail.** Decisions record who and when, but there's no full history.
- **Multi-school tenancy.** Single school per deployment.
