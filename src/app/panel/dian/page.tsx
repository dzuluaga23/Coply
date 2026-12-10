import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/data";
import { computeDianOverview } from "@/lib/dian-calc";
import { DianClient } from "./dian-client";
import { Skeleton } from "@/components/ui/skeleton";

export const instant = false;

export default function DianPage() {
  return (
    <Suspense fallback={<DianSkeleton />}>
      <DianContent />
    </Suspense>
  );
}

function DianSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 md:p-8">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-24" />
      <Skeleton className="h-64" />
    </div>
  );
}

async function DianContent() {
  const ctx = await getUserContext();
  if (!ctx?.family) redirect("/bienvenida");

  const { year, elapsedMonths, members } = await computeDianOverview(
    ctx.family.id
  );

  return (
    <DianClient
      year={year}
      elapsedMonths={elapsedMonths}
      members={members}
      familyId={ctx.family.id}
    />
  );
}
