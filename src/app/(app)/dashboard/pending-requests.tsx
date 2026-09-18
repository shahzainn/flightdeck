"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, CheckCheck, Inbox, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/primitives";
import { formatMinutes, relativeDayLabel } from "@/lib/time";
import {
  approveAllPending,
  approveBooking,
  denyBooking,
} from "@/app/actions/bookings";

export type PendingRequest = {
  id: string;
  studentName: string | null;
  instructorName: string | null;
  tailNumber: string;
  lessonName: string | null;
  date: string;
  startMinute: number;
  endMinute: number;
};

export function PendingRequests({
  requests,
  todayISO,
}: {
  requests: PendingRequest[];
  todayISO: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<string | null>(null);

  const act = async (
    key: string,
    fn: () => Promise<{ ok: boolean; message: string; conflicts?: string[] }>,
  ) => {
    setBusy(key);
    try {
      const result = await fn();
      if (result.ok) toast.success(result.message);
      else
        toast.error(result.message, {
          description: result.conflicts?.join(" "),
        });
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  if (requests.length === 0) {
    return (
      <EmptyState
        icon={Inbox}
        title="No requests waiting"
        description="Everything students have asked for has been decided."
      />
    );
  }

  return (
    <>
      <div className="divide-y divide-[var(--border)]">
        {requests.map((request) => (
          <div
            key={request.id}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5"
          >
            <div className="w-[92px] shrink-0">
              <p className="text-xs font-medium">
                {relativeDayLabel(request.date, todayISO)}
              </p>
              <p className="text-2xs text-[var(--muted-foreground)] tnum">
                {formatMinutes(request.startMinute)}–
                {formatMinutes(request.endMinute)}
              </p>
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-medium">
                {request.studentName ?? "Unassigned"}
              </p>
              <p className="truncate text-2xs text-[var(--muted-foreground)]">
                {request.tailNumber}
                {request.instructorName ? ` · ${request.instructorName}` : ""}
                {request.lessonName ? ` · ${request.lessonName}` : ""}
              </p>
            </div>

            <div className="flex shrink-0 gap-1.5">
              <Button
                variant="outline"
                size="iconSm"
                aria-label="Decline"
                disabled={busy !== null}
                onClick={() =>
                  act(`deny-${request.id}`, () => denyBooking(request.id))
                }
              >
                {busy === `deny-${request.id}` ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <X />
                )}
              </Button>
              <Button
                size="iconSm"
                aria-label="Approve"
                disabled={busy !== null}
                onClick={() =>
                  act(`ok-${request.id}`, () => approveBooking(request.id))
                }
              >
                {busy === `ok-${request.id}` ? (
                  <Loader2 className="animate-spin" />
                ) : (
                  <Check />
                )}
              </Button>
            </div>
          </div>
        ))}
      </div>

      {requests.length > 1 ? (
        <div className="border-t border-[var(--border)] px-4 py-2">
          <Button
            variant="ghost"
            size="sm"
            disabled={busy !== null}
            onClick={() => act("all", approveAllPending)}
          >
            {busy === "all" ? (
              <Loader2 className="animate-spin" />
            ) : (
              <CheckCheck />
            )}
            Approve everything that still fits
          </Button>
        </div>
      ) : null}
    </>
  );
}
