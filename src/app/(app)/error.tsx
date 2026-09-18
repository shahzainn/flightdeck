"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto mb-3 flex size-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface)]">
          <AlertTriangle className="size-4 text-[var(--danger)]" />
        </div>
        <p className="text-sm font-medium">Something went wrong</p>
        <p className="mt-1 text-xs text-[var(--muted-foreground)]">
          {error.message || "An unexpected error occurred loading this page."}
        </p>
        <Button className="mt-4" size="sm" onClick={reset}>
          Try again
        </Button>
      </div>
    </div>
  );
}
