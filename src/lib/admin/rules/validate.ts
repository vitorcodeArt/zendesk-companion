/** Regras da Zendesk para gatilhos e automações (referências de ações e de Automations), conferidas antes de salvar. */
import { TIME_FIELDS } from "./definitions";
import { getActions, getConditions } from "./model";

type Json = Record<string, unknown>;
const ANCHORS = ["status", "type", "group_id", "assignee_id", "requester_id"];

/** A ação anula a condição? (heurística: mesmo campo, ou tags que passam a impedir a condição) */
function nullifies(condition: Json, action: Json): boolean {
  if (condition.field === "current_tags") return ["current_tags", "set_tags", "remove_tags"].includes(String(action.field));
  return condition.field === action.field;
}

/** Escrevem no ticket e só existem em macros (referência de ações, "Additional actions for macros"). */
const MACRO_ONLY = ["comment_value", "comment_value_html", "comment_mode_is_public"];

const hasGroups = (q: Json) => Array.isArray(q.primary_groups_id) && q.primary_groups_id.length > 0;

/** Uma fila precisa de nome, de pelo menos uma condição e de quem atenda. */
export function queueErrors(item: Json): string[] {
  const errors: string[] = [];
  const { all, any } = getConditions(item, "queues");
  if (!String(item.name ?? "").trim()) errors.push("Informe o nome da fila.");
  if (!all.length && !any.length) errors.push("Inclua pelo menos uma condição na fila.");
  const subqueues = (Array.isArray(item.subqueues) ? item.subqueues : []) as Json[];
  if (!subqueues.length) {
    if (!hasGroups(item)) errors.push("Escolha pelo menos um grupo principal (primary_groups_id).");
  } else {
    if (subqueues.reduce((sum, s) => sum + Number(s.percentage ?? 0), 0) !== 100) errors.push("As porcentagens das subfilas precisam somar 100.");
    if (!subqueues.every(hasGroups)) errors.push("Cada subfila precisa de pelo menos um grupo principal.");
  }
  return errors;
}

/** O que a Zendesk recusa: ações inválidas em gatilhos e automações, ou uma fila incompleta. */
export function actionErrors(resource: string, item: Json): string[] {
  if (resource === "queues") return queueErrors(item);
  if (resource !== "triggers" && resource !== "automations") return [];
  const bad = [...new Set(getActions(item).map((a) => String(a.field)).filter((f) => MACRO_ONLY.includes(f)))];
  if (!bad.length) return [];
  return [`Gatilhos e automações não aceitam ${bad.join(", ")}: são ações de macro, e a Zendesk recusa a regra. Para o gatilho comentar no ticket, use a resposta automática (reply_public, com o texto em HTML); para e-mail ao cliente, notification_user.`];
}

export function validateAutomation(item: Json): { errors: string[]; warnings: string[] } {
  const { all, any } = getConditions(item, "automations");
  const actions = getActions(item);
  const errors: string[] = actionErrors("automations", item);
  const warnings: string[] = [];
  const time = all.filter((c) => TIME_FIELDS.includes(String(c.field)));
  if (!time.length) errors.push("Inclua em “Atender TODAS” pelo menos uma condição de tempo (ex.: horas desde resolvido).");
  if (!all.some((c) => ANCHORS.includes(String(c.field)))) errors.push("Inclua em “Atender TODAS” uma condição de status, tipo, grupo, atribuído ou solicitante.");
  if (any.some((c) => TIME_FIELDS.includes(String(c.field)))) errors.push("Condições de tempo só podem ficar em “Atender TODAS”.");
  if (!actions.length) errors.push("Inclua pelo menos uma ação.");
  const once = time.some((c) => c.operator === "is" || c.operator === "is_business_hours");
  if (actions.length && !once && !actions.some((a) => [...all, ...any].some((c) => nullifies(c, a)))) {
    warnings.push("Nenhuma ação parece anular uma condição. A automação rodaria repetidamente e a Zendesk costuma recusar isso (ex.: adicione uma tag e exija que ela não esteja presente).");
  }
  return { errors, warnings };
}
