import { Suspense } from "react";
import { redirect } from "next/navigation";
import { getUserContext } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import type { FamilyGoal, GoalContribution } from "@/lib/types";
import { MetasClient } from "./metas-client";
import { Skeleton } from "@/components/ui/skeleton";

export const instant = false;

export default function MetasPage() {
  return (
    <Suspense fallback={<MetasSkeleton />}>
      <MetasContent />
    </Suspense>
  );
}

function MetasSkeleton() {
  return (
    <div className="flex flex-1 flex-col gap-6 p-4 md:p-8">
      <Skeleton className="h-8 w-40" />
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-64" />
        <Skeleton className="h-64" />
      </div>
    </div>
  );
}

async function MetasContent() {
  const ctx = await getUserContext();
  if (!ctx?.family) redirect("/bienvenida");

  const supabase = await createClient();

  const [{ data: goals }, { data: contributions }] = await Promise.all([
    supabase
      .from("family_goals")
      .select("*")
      .eq("family_id", ctx.family.id)
      .order("created_at"),
    supabase
      .from("goal_contributions")
      .select("*, profile:profiles (display_name)")
      .eq("family_id", ctx.family.id)
      .order("contributed_at", { ascending: false }),
  ]);

  return (
    <MetasClient
      familyId={ctx.family.id}
      goals={(goals ?? []) as unknown as FamilyGoal[]}
      contributions={(contributions ?? []) as unknown as GoalContribution[]}
    />
  );
}
