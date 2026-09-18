"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { Input, Label, Textarea } from "@/components/ui/primitives";
import { saveAircraft } from "@/app/actions/maintenance";

export type AircraftFormValues = {
  id?: string;
  tailNumber: string;
  type: string;
  typeCode: string;
  seats: number;
  totalHours: string;
  maintenanceDueAt: string;
  nextCheckLabel: string;
  hourlyRate: string;
  notes: string;
};

const BLANK: AircraftFormValues = {
  tailNumber: "",
  type: "",
  typeCode: "",
  seats: 4,
  totalHours: "0",
  maintenanceDueAt: "",
  nextCheckLabel: "50hr Check",
  hourlyRate: "165.00",
  notes: "",
};

export function AircraftFormDialog({
  initial,
  trigger,
}: {
  initial?: AircraftFormValues;
  trigger?: React.ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [values, setValues] = React.useState<AircraftFormValues>(
    initial ?? BLANK,
  );

  React.useEffect(() => {
    if (open) setValues(initial ?? BLANK);
  }, [open, initial]);

  const set = <K extends keyof AircraftFormValues>(
    key: K,
    value: AircraftFormValues[K],
  ) => setValues((v) => ({ ...v, [key]: value }));

  const submit = async () => {
    setSaving(true);
    try {
      const result = await saveAircraft(values);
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
        {trigger ?? (
          <Button size="sm">
            <Plus />
            Add aircraft
          </Button>
        )}
      </DialogTrigger>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>
            {initial ? `Edit ${initial.tailNumber}` : "Add aircraft"}
          </DialogTitle>
          <DialogDescription>
            Airframe hours and the next-check reading drive maintenance
            forecasting.
          </DialogDescription>
        </DialogHeader>

        <DialogBody className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="af-tail">Registration</Label>
              <Input
                id="af-tail"
                value={values.tailNumber}
                onChange={(e) => set("tailNumber", e.target.value)}
                placeholder="G-ABCD"
                autoCapitalize="characters"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="af-code">Type code</Label>
              <Input
                id="af-code"
                value={values.typeCode}
                onChange={(e) => set("typeCode", e.target.value)}
                placeholder="C172"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="af-type">Type</Label>
            <Input
              id="af-type"
              value={values.type}
              onChange={(e) => set("type", e.target.value)}
              placeholder="Cessna 172S Skyhawk"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="af-seats">Seats</Label>
              <Input
                id="af-seats"
                type="number"
                min={1}
                value={values.seats}
                onChange={(e) => set("seats", Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="af-hours">Airframe hours</Label>
              <Input
                id="af-hours"
                type="number"
                step="0.1"
                inputMode="decimal"
                value={values.totalHours}
                onChange={(e) => set("totalHours", e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="af-rate">Rate per hour</Label>
              <Input
                id="af-rate"
                type="number"
                step="0.01"
                inputMode="decimal"
                value={values.hourlyRate}
                onChange={(e) => set("hourlyRate", e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="af-due">Next check due at (hours)</Label>
              <Input
                id="af-due"
                type="number"
                step="0.1"
                inputMode="decimal"
                value={values.maintenanceDueAt}
                onChange={(e) => set("maintenanceDueAt", e.target.value)}
                placeholder="3450.0"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="af-label">Check description</Label>
              <Input
                id="af-label"
                value={values.nextCheckLabel}
                onChange={(e) => set("nextCheckLabel", e.target.value)}
                placeholder="50hr Check"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="af-notes">Notes</Label>
            <Textarea
              id="af-notes"
              value={values.notes}
              onChange={(e) => set("notes", e.target.value)}
              placeholder="Avionics fit, quirks, anything worth knowing"
            />
          </div>
        </DialogBody>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={saving || !values.tailNumber || !values.type}
          >
            {saving ? <Loader2 className="animate-spin" /> : null}
            Save aircraft
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function EditAircraftButton(props: { initial: AircraftFormValues }) {
  return (
    <AircraftFormDialog
      initial={props.initial}
      trigger={
        <Button variant="outline" size="sm">
          <Pencil />
          Edit
        </Button>
      }
    />
  );
}
