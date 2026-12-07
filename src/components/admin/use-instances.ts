"use client";

import { useQuery } from "@tanstack/react-query";
import type { InstanceSummary } from "@/lib/links/server";

/** Instâncias conectadas e qual é a de trabalho. */
export function useInstances() {
  return useQuery({
    queryKey: ["instances"],
    queryFn: async ({ signal }) => {
      const res = await fetch("/api/instances", { signal });
      if (!res.ok) throw new Error("Falha ao carregar as instâncias.");
      return (await res.json()) as { instances: InstanceSummary[]; workConnectionId: string | null };
    },
    staleTime: 30_000,
  });
}
