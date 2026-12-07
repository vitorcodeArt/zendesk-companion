import { NextRequest } from "next/server";
import { zendeskJson } from "@/lib/zendesk/client";
import { adminContext, adminError, adminJson } from "@/lib/admin/http";

type Json = Record<string, unknown>;
const ROLES = ["end-user", "agent", "admin"];

/** Busca/lista paginada de usuários (a base pode ter milhares: o filtro é feito na Zendesk). */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/admin/[connectionId]/users">) {
  try {
    const { connectionId } = await ctx.params;
    const { conn } = await adminContext(connectionId);
    const sp = req.nextUrl.searchParams;
    const query = sp.get("query")?.trim().slice(0, 200) ?? "";
    const roles = sp.getAll("role").filter((r) => ROLES.includes(r));
    const page = Math.min(Math.max(Number(sp.get("page")) || 1, 1), 100);

    const params = new URLSearchParams({ per_page: "50", page: String(page) });
    let path = "/api/v2/users";
    if (query) {
      path = "/api/v2/users/search";
      params.set("query", [query, ...roles.map((r) => `role:${r}`)].join(" "));
    } else for (const r of roles) params.append("role[]", r);

    const body = await zendeskJson<{ users: Json[]; count?: number; next_page: string | null }>(conn, `${path}?${params}`);
    const users = body.users.map((u) => ({
      id: u.id, name: u.name, email: u.email, role: u.role, suspended: u.suspended, custom_role_id: u.custom_role_id, updated_at: u.updated_at,
    }));
    return adminJson({ users, count: body.count ?? null, hasMore: Boolean(body.next_page), page });
  } catch (err) {
    return adminError(err);
  }
}
