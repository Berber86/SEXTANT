import { Suspense } from "react";
import { Loader2 } from "lucide-react";
import { DashboardClient } from "@/components/dashboard-client";

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center gap-3 font-mono text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> ИНИЦИАЛИЗАЦИЯ BORT SYSTEM…
        </div>
      }
    >
      <DashboardClient />
    </Suspense>
  );
}
