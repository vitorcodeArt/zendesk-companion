"use client";

import { LuRefreshCw } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Busca os dados de novo; o ícone gira enquanto carrega. */
export function RefreshButton({ fetching, onClick }: { fetching: boolean; onClick: () => void }) {
  return (
    <Button variant="outline" size="sm" disabled={fetching} onClick={onClick}>
      <LuRefreshCw aria-hidden className={cn("size-4", fetching && "animate-spin")} /> Atualizar
    </Button>
  );
}
