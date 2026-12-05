import { LuCircleCheck } from "react-icons/lu";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";
import { confirmConnection, discardPendingConnection } from "@/lib/zendesk/actions";

type Pending = {
  id: string;
  subdomain: string;
  authType: "OAUTH" | "API_TOKEN";
  zendeskName: string | null;
  zendeskEmail: string | null;
  zendeskRole: string | null;
  zendeskUserId: string | null;
};

const roleLabel = (r: string | null) =>
  r === "admin" ? "Admin" : r === "agent" ? "Agente" : r ?? "—";

export function ConfirmStep({ conn }: { conn: Pending }) {
  const name = conn.zendeskName ?? conn.zendeskEmail ?? "Usuário";
  const facts = [
    ["Instância", `${conn.subdomain}.zendesk.com`],
    ["Perfil", roleLabel(conn.zendeskRole)],
    ["Método", conn.authType === "OAUTH" ? "OAuth" : "API token"],
    ["ID do usuário", conn.zendeskUserId ?? "—"],
  ];
  return (
    <div className="space-y-6">
      <header className="space-y-2">
        <p className="text-xs font-semibold text-sel-ring">Passo 2 de 2</p>
        <h2 className="text-2xl font-extrabold text-text">É você?</h2>
        <Badge tone="success" icon={LuCircleCheck}>Conexão verificada</Badge>
      </header>

      <div className="space-y-4 rounded-xl border border-line bg-surface-2 p-4">
        <div className="flex items-center gap-3">
          <Avatar name={name} className="size-11 text-sm" />
          <div className="min-w-0">
            <p className="truncate font-semibold text-text">{name}</p>
            <p className="truncate text-sm text-muted">{conn.zendeskEmail}</p>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
          {facts.map(([k, v]) => (
            <div key={k} className="min-w-0">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="truncate text-sm font-semibold text-text">{v}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="space-y-3">
        <form action={confirmConnection.bind(null, conn.id)}>
          <SubmitButton size="lg" className="w-full">Sim, entrar no painel</SubmitButton>
        </form>
        <form action={discardPendingConnection.bind(null, conn.id)}>
          <Button type="submit" variant="outline" size="lg" className="w-full">Não sou eu, trocar conta</Button>
        </form>
      </div>
    </div>
  );
}
