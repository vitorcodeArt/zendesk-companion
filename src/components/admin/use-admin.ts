"use client";

import { useQuery } from "@tanstack/react-query";
import type { JobStatus } from "@/lib/admin/api";

export type Item = Record<string, unknown>;

/** fetch para /api/admin/*: lança Error com a mensagem em português devolvida pela API. */
export class AdminFetchError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
  }
}

export async function adminFetch<T>(connectionId: string, path: string, init?: { method?: string; body?: unknown; signal?: AbortSignal }): Promise<T> {
  const res = await fetch(`/api/admin/${connectionId}/${path}`, {
    method: init?.method ?? "GET",
    headers: init?.body === undefined ? undefined : { "Content-Type": "application/json" },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init?.signal,
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string };
  if (!res.ok) throw new AdminFetchError(data.error ?? "Falha na requisição.", data.code);
  return data as T;
}

export function useResourceList(connectionId: string, resource: string, enabled = true) {
  return useQuery({
    enabled,
    queryKey: ["admin", connectionId, "list", resource],
    queryFn: ({ signal }) => adminFetch<{ items: Item[]; truncated: boolean; fetchedAt: string }>(connectionId, `resources/${resource}`, { signal }),
    staleTime: 30_000,
    retry: false,
  });
}

export const getJob = (connectionId: string, jobId: string) => adminFetch<{ job: JobStatus }>(connectionId, `jobs/${jobId}`);

/** Valor em um caminho "a.b.c". */
export function getByPath(item: Item, path: string): unknown {
  return path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Item)[k] : undefined), item);
}

export function itemTitle(item: Item, titleKey: string, idKey: string): string {
  const t = getByPath(item, titleKey);
  return typeof t === "string" && t ? t : `#${String(getByPath(item, idKey) ?? "?")}`;
}
