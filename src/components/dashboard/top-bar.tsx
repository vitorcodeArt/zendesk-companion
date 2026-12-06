"use client";

import { LuChevronDown, LuListChecks, LuLogOut, LuRefreshCw, LuSearch, LuSettings, LuShield } from "react-icons/lu";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuLabel, MenuLink } from "@/components/ui/menu";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { signOutAction } from "@/app/login/actions";
import { formatAgo } from "@/lib/dashboard/derive";
import type { ConnectionSummary, ViewSummary } from "@/lib/dashboard/types";
import { cn } from "@/lib/utils";

export function TopBar({
  user,
  connections,
  connection,
  views,
  view,
  search,
  onSearch,
  onSelectConnection,
  onSelectView,
  updatedAt,
  now,
  refreshing,
  onRefresh,
}: {
  user: { name: string; email: string };
  connections: ConnectionSummary[];
  connection: ConnectionSummary | null;
  views: ViewSummary[];
  view: ViewSummary | null;
  search: string;
  onSearch: (v: string) => void;
  onSelectConnection: (id: string) => void;
  onSelectView: (id: string) => void;
  updatedAt: number | null;
  now: number;
  refreshing: boolean;
  onRefresh: () => void;
}) {
  // A conexão de trabalho de um agente nunca mostra o menu Admin.
  const adminConnection = connection?.isAdmin ? connection : connections.find((c) => c.isAdmin);
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#2E2E2E] bg-header px-4 py-3 text-white">
      <div className="flex items-center gap-2 max-md:order-1">
        <span className="flex size-8 items-center justify-center rounded-lg bg-white text-header">
          <LuListChecks aria-hidden className="size-5" />
        </span>
        <span className="font-bold">Companion</span>
      </div>

      <Menu
        rootClassName="min-w-0 max-md:order-3 max-sm:flex-[1_1_40%]"
        trigger={({ props }) => (
          <Button variant="onDark" size="sm" className="max-w-full max-sm:w-full" aria-label="Selecionar instância" {...props}>
            <Dot ok={!connection?.needsReconnect} />
            <span className="min-w-0 max-w-56 truncate">{connection ? <>{connection.subdomain}<span className="max-sm:hidden">.zendesk.com</span></> : "Sem instância"}</span>
            <LuChevronDown aria-hidden className="size-4" />
          </Button>
        )}
      >
        <MenuLabel>Instâncias</MenuLabel>
        {connections.map((c) => (
          <MenuItem key={c.id} selected={c.id === connection?.id} onSelect={() => onSelectConnection(c.id)}>
            <Dot ok={!c.needsReconnect} />
            <span className="flex-1 truncate">{c.subdomain}.zendesk.com</span>
            {c.needsReconnect && <span className="text-xs text-warning-fg">precisa reconectar</span>}
          </MenuItem>
        ))}
        <MenuLink href="/connect">Conectar outra instância…</MenuLink>
      </Menu>

      <Menu
        rootClassName="min-w-0 max-md:order-4 max-sm:flex-[1_1_40%]"
        trigger={({ props }) => (
          <Button variant="onDark" size="sm" className="max-w-full max-sm:w-full" aria-label="Selecionar visualização" disabled={views.length === 0} {...props}>
            <span className="min-w-0 max-w-[18rem] truncate"><span className="max-sm:hidden">Visualização: </span>{view?.title ?? "—"}</span>
            <LuChevronDown aria-hidden className="size-4" />
          </Button>
        )}
      >
        <MenuLabel>Visualizações</MenuLabel>
        {views.map((v) => (
          <MenuItem key={v.id} selected={v.id === view?.id} onSelect={() => onSelectView(v.id)}>
            <span className="truncate">{v.title}</span>
          </MenuItem>
        ))}
      </Menu>

      <div className="relative min-w-0 basis-full max-md:order-5 md:basis-auto md:flex-1">
        <LuSearch aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-[#5c5c5c]" />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Buscar por assunto, solicitante ou #id"
          aria-label="Buscar tickets"
          className="min-h-11 w-full rounded-lg bg-white py-2 pr-3 pl-9 text-base text-[#1f1f1f] placeholder:text-[#5c5c5c] focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none sm:text-sm md:min-h-10"
        />
      </div>

      <div className="ml-auto flex items-center gap-2 max-md:order-2 md:ml-0">
        {updatedAt !== null && (
          <span className="hidden text-xs text-header-muted lg:inline">
            Atualizado {formatAgo(now - updatedAt)}
          </span>
        )}
        <Button
          variant="onDark"
          size="sm"
          className="max-sm:min-w-11"
          aria-label="Atualizar agora"
          onClick={onRefresh}
          disabled={refreshing}
        >
          <LuRefreshCw aria-hidden className={cn("size-4", refreshing && "animate-spin")} />
        </Button>
        <ThemeToggle onDark />
        <Menu
          align="right"
          trigger={({ props }) => (
            <button
              type="button"
              aria-label="Menu do usuário"
              className="flex size-11 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:ring-offset-2 focus-visible:ring-offset-header focus-visible:outline-none md:size-10"
              {...props}
            >
              <Avatar name={user.name} onDark className="size-10 text-sm" />
            </button>
          )}
        >
          <div className="px-3 py-2">
            <p className="truncate text-sm font-semibold">{user.name}</p>
            <p className="truncate text-xs text-muted">{user.email}</p>
          </div>
          {adminConnection && (
            <MenuLink href={`/admin/${adminConnection.id}`}>
              <LuShield aria-hidden className="size-4" /> Administração
            </MenuLink>
          )}
          <MenuLink href="/settings">
            <LuSettings aria-hidden className="size-4" /> Configurações
          </MenuLink>
          <form action={signOutAction}>
            <button
              type="submit"
              role="menuitem"
              className="flex min-h-11 w-full items-center gap-2 rounded-md px-3 py-2 text-left text-sm hover:bg-chip md:min-h-9"
            >
              <LuLogOut aria-hidden className="size-4" /> Sair
            </button>
          </form>
        </Menu>
      </div>
    </header>
  );
}

function Dot({ ok }: { ok: boolean }) {
  return (
    <span
      role="img"
      aria-label={ok ? "conectada" : "precisa reconectar"}
      className={cn("size-2 shrink-0 rounded-full", ok ? "bg-[#3ecf8e]" : "bg-[#f5a623]")}
    />
  );
}
