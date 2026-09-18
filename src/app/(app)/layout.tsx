import { AppShell } from "@/components/app-shell";
import { requireUser } from "@/lib/rbac";
import { getSettings } from "@/lib/queries";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireUser();
  const settings = await getSettings();

  return (
    <AppShell user={user} schoolName={settings.name}>
      {children}
    </AppShell>
  );
}
