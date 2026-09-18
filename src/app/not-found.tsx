import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[var(--surface)] p-6">
      <div className="text-center">
        <p className="text-2xs font-medium tracking-wide text-[var(--muted-foreground)] uppercase">
          404
        </p>
        <h1 className="mt-1 text-lg font-semibold tracking-tight">
          Page not found
        </h1>
        <p className="mt-1 text-sm text-[var(--muted-foreground)]">
          That page doesn&apos;t exist, or you don&apos;t have access to it.
        </p>
        <Button asChild className="mt-4" size="sm">
          <Link href="/dashboard">Back to dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
