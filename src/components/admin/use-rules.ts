"use client";

import { useQuery } from "@tanstack/react-query";
import type { Definitions, Option } from "@/lib/admin/rules/definitions";
import { hasActions, hasConditions } from "@/lib/admin/rules/model";
import { adminFetch, useResourceList, type Item } from "./use-admin";

export type RuleData = {
  isRule: boolean;
  pending: boolean;
  error: string | null;
  definitions: Definitions | undefined;
  groups: Option[];
  /** Categorias de gatilhos (vazio quando a conta não usa). */
  categories: Item[];
  categoriesPending: boolean;
};

export function useRuleData(connectionId: string, resource: string): RuleData {
  const isRule = hasConditions(resource) || hasActions(resource);
  const q = useQuery({
    queryKey: ["admin", connectionId, "definitions", resource],
    queryFn: ({ signal }) => adminFetch<{ definitions: Definitions; groups: Option[] }>(connectionId, `definitions/${resource}`, { signal }),
    enabled: isRule,
    staleTime: 5 * 60_000,
    retry: false,
  });
  const isTrigger = resource === "triggers";
  const categories = useResourceList(connectionId, "trigger-categories", isTrigger);
  return {
    isRule,
    pending: isRule && q.isPending,
    error: q.isError ? q.error.message : null,
    definitions: q.data?.definitions,
    groups: q.data?.groups ?? [],
    categories: isTrigger ? (categories.data?.items ?? []) : [],
    categoriesPending: isTrigger && categories.isPending,
  };
}
