import { Suspense } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { Skeleton } from "@/components/ui/skeleton";
import { DashboardApp } from "@/components/dashboard/dashboard-app";

async function Panel() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const user = { name: session.user.name ?? session.user.email ?? "Usuário", email: session.user.email ?? "" };
  return (
    <Suspense fallback={<Skeleton className="m-4 h-96" />}>
      <DashboardApp user={user} />
    </Suspense>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<Skeleton className="m-4 h-96" />}>
      <Panel />
    </Suspense>
  );
}
