"use client";

import { isFieldResource, hasOptions, optionErrors, type FieldOption } from "@/lib/admin/fields";
import { variantErrors, type Variant } from "@/lib/admin/dynamic-content";
import { DynamicContentEditor, SupportAddressEditor, WebhookEditor } from "./account-editors";
import { QueueEditor } from "./queue-editor";
import { GroupEditor, OrganizationEditor, RoleEditor, UserEditor } from "./people-editors";
import { RuleEditor, blockingErrors as ruleErrors, type EditorProps } from "./rule-editors";
import { FieldEditor, FormEditor } from "./ticket-editors";
import type { Item } from "./use-admin";

/** Erros que impedem salvar (a aba JSON continua livre para corrigir). */
export function blockingErrors(resource: string, draft: Item): string[] {
  if (isFieldResource(resource)) return hasOptions(draft.type) ? optionErrors((draft.custom_field_options ?? []) as FieldOption[]) : [];
  if (resource === "users" && !draft.id && !draft.email) return ["Informe o e-mail."];
  if (resource === "dynamic-content") return variantErrors((draft.variants ?? []) as Variant[]);
  return ruleErrors(resource, draft);
}

const EDITORS: Record<string, (p: EditorProps) => React.ReactNode> = {
  "ticket-fields": FieldEditor,
  "user-fields": FieldEditor,
  "organization-fields": FieldEditor,
  "ticket-forms": FormEditor,
  groups: GroupEditor,
  organizations: OrganizationEditor,
  users: UserEditor,
  roles: RoleEditor,
  "dynamic-content": DynamicContentEditor,
  "support-addresses": SupportAddressEditor,
  webhooks: WebhookEditor,
  queues: QueueEditor,
};

export const hasWideEditor = (resource: string) => resource in EDITORS || resource === "schedules";

/** Parte específica de cada recurso na aba "Formulário". */
export function ResourceEditor(props: EditorProps) {
  const Editor = EDITORS[props.resource] ?? RuleEditor;
  return <Editor {...props} />;
}
