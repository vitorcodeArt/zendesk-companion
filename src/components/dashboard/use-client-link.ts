"use client";

import { useQuery } from "@tanstack/react-query";
import type { NormalizedTicket } from "@/lib/dashboard/types";
import type { ClientLinkResponse } from "@/lib/links/types";

export function useClientLink(connectionId: string | null, ticket: NormalizedTicket | null) {
  const org = ticket?.organizationId != null ? String(ticket.organizationId) : "";
  return useQuery({
    enabled: Boolean(connectionId && ticket),
    queryKey: ["client-link", connectionId, ticket?.id, org],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams({ c: connectionId!, t: String(ticket!.id), org, name: ticket!.organizationName ?? "" });
      const res = await fetch(`/api/client-link?${params}`, { signal });
      if (!res.ok) throw new Error("Falha ao carregar o vínculo.");
      return (await res.json()) as ClientLinkResponse;
    },
    staleTime: 15_000,
  });
}
