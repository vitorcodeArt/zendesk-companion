import { LuPlug, LuTriangleAlert } from "react-icons/lu";
import { Button, buttonStyles } from "./button";

/** Passe `reconnectHref` (link) ou `onReconnect` (handler, só em Client Components). */
export function ErrorState({
  title = "Não foi possível carregar os dados",
  description = "A conexão com a Zendesk falhou ou expirou.",
  reconnectHref,
  onReconnect,
}: {
  title?: string;
  description?: string;
  reconnectHref?: string;
  onReconnect?: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 rounded-xl border border-line bg-danger-bg px-6 py-12 text-center">
      <LuTriangleAlert aria-hidden className="size-8 text-danger-fg" />
      <h3 className="text-base font-semibold text-danger-fg">{title}</h3>
      <p className="max-w-sm text-sm text-text">{description}</p>
      {reconnectHref ? (
        <a href={reconnectHref} className={buttonStyles({ variant: "outline" })}>
          <LuPlug aria-hidden className="size-4" /> Reconectar
        </a>
      ) : onReconnect ? (
        <Button variant="outline" onClick={onReconnect}>
          <LuPlug aria-hidden className="size-4" /> Reconectar
        </Button>
      ) : null}
    </div>
  );
}
