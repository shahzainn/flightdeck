"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Loader2 } from "lucide-react";
import {
  Card,
  CardHeader,
  CardTitle,
} from "@/components/ui/primitives";
import { cn } from "@/lib/utils";
import { formatISODate } from "@/lib/time";
import { setExerciseProgress } from "@/app/actions/people";

export type ExerciseRow = {
  id: string;
  code: string;
  name: string;
  completed: boolean;
  instructorName: string | null;
  completedAt: string | null;
};

export function ProgressChecklist({
  studentId,
  exercises,
  canEdit,
}: {
  studentId: string;
  exercises: ExerciseRow[];
  canEdit: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);
  // Optimistic local state so a tick responds instantly on a phone.
  const [local, setLocal] = React.useState(exercises);

  React.useEffect(() => setLocal(exercises), [exercises]);

  const done = local.filter((e) => e.completed).length;
  const percent = local.length > 0 ? (done / local.length) * 100 : 0;

  const toggle = async (exercise: ExerciseRow) => {
    if (!canEdit || busy) return;
    const next = !exercise.completed;
    setBusy(exercise.id);
    setLocal((rows) =>
      rows.map((r) => (r.id === exercise.id ? { ...r, completed: next } : r)),
    );

    try {
      const result = await setExerciseProgress({
        studentId,
        exerciseId: exercise.id,
        completed: next,
      });
      if (result.ok) {
        toast.success(result.message);
        router.refresh();
      } else {
        toast.error(result.message);
        setLocal(exercises); // roll back
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Syllabus progress</CardTitle>
          <p className="mt-0.5 text-xs text-[var(--muted-foreground)]">
            {done} of {local.length} exercises signed off
          </p>
        </div>
        <span className="text-sm font-semibold tnum">
          {Math.round(percent)}%
        </span>
      </CardHeader>

      <div className="px-4 pt-3">
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--muted)]">
          <div
            className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      </div>

      <div className="grid gap-px p-4 sm:grid-cols-2">
        {local.map((exercise) => (
          <button
            key={exercise.id}
            type="button"
            disabled={!canEdit || busy !== null}
            onClick={() => toggle(exercise)}
            title={
              exercise.completedAt
                ? `Signed off ${formatISODate(exercise.completedAt)}${
                    exercise.instructorName
                      ? ` by ${exercise.instructorName}`
                      : ""
                  }`
                : undefined
            }
            className={cn(
              "flex items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors",
              canEdit ? "hover:bg-[var(--muted)]" : "cursor-default",
              !canEdit && "opacity-100",
            )}
          >
            <span
              className={cn(
                "flex size-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors",
                exercise.completed
                  ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-foreground)]"
                  : "border-[var(--border-strong)]",
              )}
            >
              {busy === exercise.id ? (
                <Loader2 className="size-2.5 animate-spin" />
              ) : exercise.completed ? (
                <Check className="size-3" strokeWidth={3} />
              ) : null}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  "block truncate text-xs",
                  exercise.completed
                    ? "text-[var(--muted-foreground)]"
                    : "font-medium",
                )}
              >
                <span className="tnum">{exercise.code}</span> — {exercise.name}
              </span>
            </span>
          </button>
        ))}
      </div>

      {!canEdit ? (
        <p className="border-t border-[var(--border)] px-4 py-2 text-2xs text-[var(--muted-foreground)]">
          Only your instructor can sign off exercises.
        </p>
      ) : null}
    </Card>
  );
}
