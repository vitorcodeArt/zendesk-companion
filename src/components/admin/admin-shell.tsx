"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LuArrowLeft, LuChevronDown, LuChevronRight, LuHistory, LuLayoutDashboard, LuLock, LuMenu, LuMessagesSquare, LuSparkles } from "react-icons/lu";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuLabel } from "@/components/ui/menu";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { GROUP_LABELS, RESOURCES, type GroupKey } from "@/lib/admin/resources";
import { cn } from "@/lib/utils";
import { AdminProvider, type AdminInstance } from "./admin-context";
import { Drawer } from "./overlay";

// Cores com contraste suficiente para texto branco; cada instância recebe sempre a mesma.
const BADGE_COLORS = ["#6D28D9", "#0F766E", "#B45309", "#BE185D", "#1D4ED8", "#4D7C0F", "#B91C1C", "#0E7490"];
export function instanceColor(subdomain: string) {
  let h = 0;
  for (const ch of subdomain) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return BADGE_COLORS[h % BADGE_COLORS.length];
}

const GROUPS: GroupKey[] = ["rules", "tickets", "people", "account"];

const itemCls = (active: boolean) =>
  cn(
    "flex min-h-11 items-center gap-2 rounded-lg px-3 text-sm focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none md:min-h-9",
    active ? "bg-sel-bg font-semibold text-text" : "text-text hover:bg-chip",
  );

function NavTree({ base, pathname, onNavigate }: { base: string; pathname: string; onNavigate?: () => void }) {
  const [closed, setClosed] = useState<Set<GroupKey>>(new Set());
  const link = (href: string, children: ReactNode) => (
    <Link href={href} onClick={onNavigate} aria-current={pathname === href ? "page" : undefined} className={itemCls(pathname === href)}>
      {children}
    </Link>
  );
  return (
    <nav aria-label="Administração" className="space-y-3">
      <div className="space-y-0.5">
        {link(base, <><LuLayoutDashboard aria-hidden className="size-4" /> Visão geral</>)}
        {link(`${base}/history`, <><LuHistory aria-hidden className="size-4" /> Histórico</>)}
        {link(`${base}/proposals`, <><LuSparkles aria-hidden className="size-4" /> Propostas do Claude</>)}
        {link(`${base}/sunshine`, <><LuMessagesSquare aria-hidden className="size-4" /> Sunshine</>)}
      </div>
      {GROUPS.map((g) => {
        const open = !closed.has(g);
        return (
          <div key={g}>
            <button
              type="button" aria-expanded={open}
              onClick={() => setClosed((s) => { const next = new Set(s); if (!next.delete(g)) next.add(g); return next; })}
              className="flex min-h-11 w-full items-center gap-1 rounded-lg px-2 text-xs font-bold text-muted uppercase focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none md:min-h-8"
            >
              {open ? <LuChevronDown aria-hidden className="size-3.5" /> : <LuChevronRight aria-hidden className="size-3.5" />}
              {GROUP_LABELS[g]}
            </button>
            {open && (
              <ul className="space-y-0.5">
                {RESOURCES.filter((r) => r.group === g && !r.hidden).map((r) => (
                  <li key={r.key}>
                    {link(`${base}/${r.key}`, (
                      <>
                        <span className="min-w-0 flex-1 truncate">{r.label}</span>
                        {r.status === "soon" && <span className="rounded bg-chip px-1.5 text-[11px] text-muted">Em breve</span>}
                      </>
                    ))}
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
    </nav>
  );
}

export function AdminShell({
  instance, instances, children,
}: { instance: AdminInstance; instances: { id: string; subdomain: string }[]; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawer, setDrawer] = useState(false);
  const base = `/admin/${instance.connectionId}`;
  const color = instanceColor(instance.subdomain);

  return (
    <AdminProvider value={instance}>
      <div className="flex min-h-dvh flex-col bg-bg">
        <header className="flex flex-wrap items-center gap-2 border-b border-[#2E2E2E] bg-header px-4 py-3 text-white" style={{ boxShadow: `inset 0 -3px 0 ${color}` }}>
          <Button variant="onDark" size="sm" className="md:hidden" aria-label="Abrir menu de administração" onClick={() => setDrawer(true)}>
            <LuMenu aria-hidden className="size-4" />
          </Button>
          <Link href="/" className="flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-semibold hover:bg-white/10 focus-visible:ring-2 focus-visible:ring-sel-ring focus-visible:outline-none">
            <LuArrowLeft aria-hidden className="size-4" /> Painel
          </Link>
          <span className="font-bold max-sm:hidden">Administração</span>
          <Menu
            rootClassName="min-w-0"
            trigger={({ props }) => (
              <button
                type="button" aria-label={`Instância ${instance.subdomain}. Trocar de instância`}
                className="flex min-h-11 max-w-full items-center gap-2 rounded-full px-4 text-sm font-bold text-white focus-visible:ring-2 focus-visible:ring-white focus-visible:outline-none md:min-h-9"
                style={{ backgroundColor: color }} {...props}
              >
                <span className="truncate">{instance.subdomain}<span className="max-sm:hidden">.zendesk.com</span></span>
                <LuChevronDown aria-hidden className="size-4 shrink-0" />
              </button>
            )}
          >
            <MenuLabel>Instâncias de administração</MenuLabel>
            {instances.map((i) => (
              <MenuItem key={i.id} selected={i.id === instance.connectionId} onSelect={() => router.push(pathname.replace(base, `/admin/${i.id}`))}>
                <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ backgroundColor: instanceColor(i.subdomain) }} />
                <span className="truncate">{i.subdomain}.zendesk.com</span>
              </MenuItem>
            ))}
          </Menu>
          {instance.readOnly && (
            <span className="flex items-center gap-1.5 rounded-full bg-warning-bg px-3 py-1 text-xs font-bold text-warning-fg">
              <LuLock aria-hidden className="size-3.5" /> Somente leitura
            </span>
          )}
          <span className="ml-auto"><ThemeToggle onDark /></span>
        </header>

        <div className="flex min-w-0 flex-1">
          {/* a borda vai até o fim da página; o menu acompanha a rolagem e rola sozinho se não couber */}
          <aside className="hidden w-60 shrink-0 border-r border-line bg-surface md:block">
            <div className="sticky top-0 max-h-dvh overflow-y-auto overscroll-contain p-3">
              <NavTree base={base} pathname={pathname} />
            </div>
          </aside>
          <main key={instance.connectionId} className="min-w-0 flex-1 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{children}</main>
        </div>

        {drawer && (
          <Drawer title="Administração" onClose={() => setDrawer(false)}>
            <NavTree base={base} pathname={pathname} onNavigate={() => setDrawer(false)} />
          </Drawer>
        )}
      </div>
    </AdminProvider>
  );
}
