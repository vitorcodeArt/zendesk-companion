"use client";

import { useEffect, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { DashboardResponse } from "@/lib/dashboard/types";

export const REFETCH_MS = 2 * 60_000;
export const TICK_MS = 30_000;

export function useDashboardQuery(connectionId: string | null, viewId: string | null) {
  return useQuery({
    queryKey: ["dashboard", connectionId, viewId],
    queryFn: async ({ signal }): Promise<DashboardResponse> => {
      const p = new URLSearchParams();
      if (connectionId) p.set("c", connectionId);
      if (viewId) p.set("v", viewId);
      const res = await fetch(`/api/dashboard?${p}`, { signal });
      if (!res.ok) throw new Error(res.status === 401 ? "Sessão expirada" : "Falha ao carregar os tickets");
      return res.json();
    },
    placeholderData: keepPreviousData,
    refetchInterval: REFETCH_MS,
    refetchIntervalInBackground: false, // só com a aba visível
  });
}

/** Relógio do client: atualiza a cada 30s sem refetch (contagem regressiva do SLA). */
export function useNow(intervalMs = TICK_MS) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    const onVisible = () => document.visibilityState === "visible" && setNow(Date.now());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
  return now;
}
