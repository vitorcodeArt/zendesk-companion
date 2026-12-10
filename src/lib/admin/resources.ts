/**
 * Registro de recursos do Admin. Só dados (sem funções), para poder ser enviado ao client.
 * O motor genérico (api.ts, write.ts) e as telas leem tudo daqui.
 */

export type GroupKey = "overview" | "rules" | "tickets" | "people" | "account";
export type FieldType = "text" | "textarea" | "boolean" | "number" | "select";

export type FormField = {
  key: string;
  label: string;
  type: FieldType;
  options?: { value: string; label: string }[];
  help?: string;
  required?: boolean;
  /** Definido na criação; a Zendesk não deixa mudar depois. */
  createOnly?: boolean;
};
export type Column = { key: string; label: string; kind?: "text" | "bool" | "date" | "id" | "count" };
export type FilterDef = { key: string; label: string; options: { value: string; label: string }[] };

export type ResourceDef = {
  key: string;
  label: string;
  group: GroupKey;
  /** "soon": a aba existe mas ainda mostra "Em breve". */
  status: "ready" | "soon";
  /** Chave do objeto no corpo das escritas/respostas (ex.: "trigger"). */
  singular: string;
  /** Chave da coleção na resposta da listagem (ex.: "triggers"). */
  collection: string;
  idKey: string;
  titleKey: string;
  paginate: "offset" | "cursor";
  endpoints: {
    list: string;
    /** `{id}` é substituído. */
    show?: string;
    create?: string;
    update?: string;
    delete?: string;
    /**
     * `bodyKey`: PUT com `{[bodyKey]: ids}`. `positions`: PUT update_many com `{[collection]: [{id, position}]}`
     * (automações, macros e visualizações não têm endpoint de reordenar).
     */
    reorder?: { path: string; bodyKey?: string; positions?: boolean; activeOnly?: boolean; method?: "PUT" | "PATCH" };
    /** PUT com `{[collection]: [{id, ...}]}` */
    bulkUpdate?: string;
    /** DELETE com `?ids=1,2,3` */
    bulkDelete?: string;
  };
  /** Como ativar/desativar. Ex.: triggers `{key:"active", on:true, off:false}`; webhooks `{key:"status", on:"active", off:"inactive"}`. */
  active?: { key: string; on: unknown; off: unknown };
  columns: Column[];
  searchKeys: string[];
  filters: FilterDef[];
  form: FormField[];
  /** Modelo para "Novo". */
  template: Record<string, unknown>;
  canClone: boolean;
  readOnly: boolean;
  /** Fora do menu lateral (gerenciado dentro de outra tela). */
  hidden?: boolean;
  /** Método do update (padrão PUT). */
  updateMethod?: "PUT" | "PATCH";
  /** Listagem alternativa quando o plano não aceita os sideloads de `endpoints.list`. */
  listFallback?: string;
  /** Caminho no Admin Center da Zendesk (para o link "Abrir no Admin Center"). */
  adminCenterPath: string;
  hint?: string;
};

export const GROUP_LABELS: Record<GroupKey, string> = {
  overview: "Geral",
  rules: "Regras",
  tickets: "Tickets",
  people: "Pessoas",
  account: "Conta",
};

const activeFilter: FilterDef = {
  key: "active",
  label: "Situação",
  options: [{ value: "true", label: "Ativos" }, { value: "false", label: "Inativos" }],
};

const STATUS_CATEGORIES = [
  { value: "new", label: "Novo" }, { value: "open", label: "Aberto" }, { value: "pending", label: "Pendente" },
  { value: "hold", label: "Em espera" }, { value: "solved", label: "Resolvido" },
];

const base = {
  paginate: "offset" as const,
  idKey: "id",
  titleKey: "title",
  filters: [] as FilterDef[],
  form: [] as FormField[],
  template: {} as Record<string, unknown>,
  canClone: true,
  readOnly: false,
  status: "ready" as const,
};
const idCol: Column = { key: "id", label: "ID", kind: "id" };
const updatedCol: Column = { key: "updated_at", label: "Atualizado", kind: "date" };
const activeCol: Column = { key: "active", label: "Ativo", kind: "bool" };
const titleField: FormField = { key: "title", label: "Título", type: "text", required: true };
const activeField: FormField = { key: "active", label: "Ativo", type: "boolean" };
const nameField: FormField = { key: "name", label: "Nome", type: "text", required: true };
const descField: FormField = { key: "description", label: "Descrição", type: "textarea" };

const ruleLike = (
  key: string, label: string, singular: string, path: string, extra: Partial<ResourceDef> = {},
): ResourceDef => ({
  ...base,
  key, label, group: "rules", singular, collection: `${singular}s`,
  active: { key: "active", on: true, off: false },
  endpoints: {
    list: `/api/v2/${path}?per_page=100`,
    show: `/api/v2/${path}/{id}`,
    create: `/api/v2/${path}`,
    update: `/api/v2/${path}/{id}`,
    delete: `/api/v2/${path}/{id}`,
    bulkUpdate: `/api/v2/${path}/update_many`,
    bulkDelete: `/api/v2/${path}/destroy_many`,
  },
  columns: [idCol, { key: "title", label: "Título" }, activeCol, { key: "position", label: "Posição", kind: "count" }, updatedCol],
  searchKeys: ["title", "description"],
  filters: [activeFilter],
  form: [titleField, activeField, descField],
  adminCenterPath: `/admin/objects-rules/rules/${path}`,
  ...extra,
});

export const RESOURCES: ResourceDef[] = [
  // --- Regras ---
  ruleLike("triggers", "Gatilhos", "trigger", "triggers", {
    endpoints: {
      list: "/api/v2/triggers?per_page=100",
      show: "/api/v2/triggers/{id}",
      create: "/api/v2/triggers",
      update: "/api/v2/triggers/{id}",
      delete: "/api/v2/triggers/{id}",
      reorder: { path: "/api/v2/triggers/reorder", bodyKey: "trigger_ids", activeOnly: true },
      bulkUpdate: "/api/v2/triggers/update_many",
      bulkDelete: "/api/v2/triggers/destroy_many",
    },
    template: { title: "Novo gatilho", active: false, conditions: { all: [{ field: "status", operator: "is", value: "new" }], any: [] }, actions: [] },
  }),
  ruleLike("automations", "Automações", "automation", "automations", {
    endpoints: {
      list: "/api/v2/automations?per_page=100",
      show: "/api/v2/automations/{id}",
      create: "/api/v2/automations",
      update: "/api/v2/automations/{id}",
      delete: "/api/v2/automations/{id}",
      reorder: { path: "/api/v2/automations/update_many", positions: true },
      bulkUpdate: "/api/v2/automations/update_many",
      bulkDelete: "/api/v2/automations/destroy_many",
    },
    template: { title: "Nova automação", active: false, all: [{ field: "status", operator: "is", value: "solved" }, { field: "SOLVED", operator: "greater_than", value: "96" }], any: [], actions: [{ field: "status", value: "closed" }] },
  }),
  ruleLike("macros", "Macros", "macro", "macros", {
    endpoints: {
      list: "/api/v2/macros?per_page=100&include=usage_7d,usage_30d",
      show: "/api/v2/macros/{id}",
      create: "/api/v2/macros",
      update: "/api/v2/macros/{id}",
      delete: "/api/v2/macros/{id}",
      reorder: { path: "/api/v2/macros/update_many", positions: true },
      bulkUpdate: "/api/v2/macros/update_many",
      bulkDelete: "/api/v2/macros/destroy_many",
    },
    template: { title: "Nova macro", active: false, actions: [{ field: "status", value: "pending" }] },
    listFallback: "/api/v2/macros?per_page=100",
    columns: [idCol, { key: "title", label: "Título" }, activeCol, { key: "usage_7d", label: "Uso 7 dias", kind: "count" }, { key: "usage_30d", label: "Uso 30 dias", kind: "count" }, updatedCol],
    adminCenterPath: "/admin/workspaces/agent-workspace/macros",
  }),
  ruleLike("views", "Visualizações", "view", "views", {
    endpoints: {
      list: "/api/v2/views?per_page=100",
      show: "/api/v2/views/{id}",
      create: "/api/v2/views",
      update: "/api/v2/views/{id}",
      delete: "/api/v2/views/{id}",
      reorder: { path: "/api/v2/views/update_many", positions: true },
      bulkUpdate: "/api/v2/views/update_many",
      bulkDelete: "/api/v2/views/destroy_many",
    },
    template: { title: "Nova visualização", active: false, all: [{ field: "status", operator: "less_than", value: "solved" }], output: { columns: ["status", "requester", "created", "subject"] } },
    adminCenterPath: "/admin/workspaces/agent-workspace/views",
  }),
  {
    ...base,
    key: "slas", label: "SLAs", group: "rules", singular: "sla_policy", collection: "sla_policies",
    endpoints: {
      list: "/api/v2/slas/policies",
      show: "/api/v2/slas/policies/{id}",
      create: "/api/v2/slas/policies",
      update: "/api/v2/slas/policies/{id}",
      delete: "/api/v2/slas/policies/{id}",
      reorder: { path: "/api/v2/slas/policies/reorder", bodyKey: "sla_policy_ids" },
    },
    columns: [idCol, { key: "title", label: "Título" }, { key: "position", label: "Posição", kind: "count" }, updatedCol],
    searchKeys: ["title", "description"],
    form: [titleField, descField],
    template: { title: "Nova política de SLA", filter: { all: [{ field: "type", operator: "is", value: "incident" }], any: [] }, policy_metrics: [] },
    adminCenterPath: "/admin/objects-rules/rules/slas",
    hint: "SLAs exigem um plano com essa funcionalidade.",
  },
  {
    ...base,
    key: "group-slas", label: "SLAs por grupo", group: "rules", singular: "group_sla_policy", collection: "group_sla_policies",
    endpoints: {
      list: "/api/v2/group_slas/policies",
      show: "/api/v2/group_slas/policies/{id}",
      create: "/api/v2/group_slas/policies",
      update: "/api/v2/group_slas/policies/{id}",
      delete: "/api/v2/group_slas/policies/{id}",
      reorder: { path: "/api/v2/group_slas/policies/reorder", bodyKey: "group_sla_policy_ids" },
    },
    columns: [{ key: "title", label: "Título" }, { key: "position", label: "Posição", kind: "count" }, updatedCol],
    searchKeys: ["title", "description"],
    form: [titleField, descField],
    template: { title: "Nova política de SLA de grupo", filter: { all: [{ field: "group_id", operator: "includes", value: [] }] }, policy_metrics: [] },
    adminCenterPath: "/admin/objects-rules/rules/slas",
    hint: "SLA de grupo exige plano Enterprise e uma condição de grupo.",
  },
  {
    ...base,
    key: "queues", label: "Filas (omnichannel)", group: "rules", singular: "queue", collection: "queues", titleKey: "name",
    endpoints: {
      list: "/api/v2/queues",
      show: "/api/v2/queues/{id}",
      create: "/api/v2/queues",
      update: "/api/v2/queues/{id}",
      delete: "/api/v2/queues/{id}",
      reorder: { path: "/api/v2/queues/order", bodyKey: "queue_ids", method: "PATCH" },
    },
    columns: [{ key: "name", label: "Nome" }, { key: "description", label: "Descrição" }, { key: "order", label: "Ordem", kind: "count" }, updatedCol],
    searchKeys: ["name", "description"], canClone: false,
    form: [nameField, descField, { key: "priority", label: "Prioridade", type: "number", help: "Quanto maior, antes os tickets desta fila são atribuídos." }],
    template: { name: "Nova fila", description: "", priority: 1, definition: { all: [{ field: "priority", operator: "is", value: "urgent" }], any: [] }, primary_groups_id: [], secondary_groups_id: [] },
    adminCenterPath: "/admin/objects-rules",
  },
  {
    ...base,
    key: "schedules", label: "Horários", group: "rules", singular: "schedule", collection: "schedules", titleKey: "name",
    endpoints: {
      list: "/api/v2/business_hours/schedules",
      show: "/api/v2/business_hours/schedules/{id}",
      create: "/api/v2/business_hours/schedules",
      update: "/api/v2/business_hours/schedules/{id}",
      delete: "/api/v2/business_hours/schedules/{id}",
    },
    columns: [idCol, { key: "name", label: "Nome" }, { key: "time_zone", label: "Fuso" }, updatedCol],
    searchKeys: ["name", "time_zone"],
    form: [nameField, { key: "time_zone", label: "Fuso horário", type: "text", help: "Ex.: Brasilia" }],
    template: { name: "Novo horário", time_zone: "Brasilia", intervals: [1, 2, 3, 4, 5].map((d) => ({ start_time: d * 1440 + 540, end_time: d * 1440 + 1080 })), holidays: [] },
    adminCenterPath: "/admin/objects-rules/rules/schedules",
  },

  {
    ...base,
    key: "trigger-categories", label: "Categorias de gatilhos", group: "rules", hidden: true,
    singular: "trigger_category", collection: "trigger_categories", titleKey: "name", paginate: "cursor", canClone: false,
    endpoints: {
      list: "/api/v2/trigger_categories?page[size]=100&sort=position",
      show: "/api/v2/trigger_categories/{id}",
      create: "/api/v2/trigger_categories",
      update: "/api/v2/trigger_categories/{id}",
      delete: "/api/v2/trigger_categories/{id}",
    },
    updateMethod: "PATCH",
    columns: [idCol, { key: "name", label: "Nome" }, { key: "position", label: "Posição", kind: "count" }],
    searchKeys: ["name"],
    form: [nameField],
    template: { name: "Nova categoria" },
    adminCenterPath: "/admin/objects-rules/rules/triggers",
  },

  // --- Tickets ---
  {
    ...base,
    key: "ticket-fields", label: "Campos de ticket", group: "tickets", singular: "ticket_field", collection: "ticket_fields",
    active: { key: "active", on: true, off: false },
    endpoints: {
      list: "/api/v2/ticket_fields",
      show: "/api/v2/ticket_fields/{id}",
      create: "/api/v2/ticket_fields",
      update: "/api/v2/ticket_fields/{id}",
      delete: "/api/v2/ticket_fields/{id}",
      reorder: { path: "/api/v2/ticket_fields/reorder", bodyKey: "ticket_field_ids" },
    },
    columns: [idCol, { key: "title", label: "Título" }, { key: "type", label: "Tipo" }, activeCol, updatedCol],
    searchKeys: ["title", "type", "description"],
    filters: [activeFilter],
    form: [titleField, activeField, descField],
    template: { type: "text", title: "Novo campo", active: true },
    adminCenterPath: "/admin/objects-rules/tickets/ticket-fields",
  },
  {
    ...base,
    key: "ticket-forms", label: "Formulários", group: "tickets", singular: "ticket_form", collection: "ticket_forms", titleKey: "name",
    active: { key: "active", on: true, off: false },
    endpoints: {
      list: "/api/v2/ticket_forms",
      show: "/api/v2/ticket_forms/{id}",
      create: "/api/v2/ticket_forms",
      update: "/api/v2/ticket_forms/{id}",
      delete: "/api/v2/ticket_forms/{id}",
      reorder: { path: "/api/v2/ticket_forms/reorder", bodyKey: "ticket_form_ids" },
    },
    columns: [idCol, { key: "name", label: "Nome" }, activeCol, { key: "position", label: "Posição", kind: "count" }, updatedCol],
    searchKeys: ["name", "display_name"],
    filters: [activeFilter],
    form: [nameField, { key: "display_name", label: "Nome exibido", type: "text" }, activeField],
    template: { name: "Novo formulário", display_name: "Novo formulário", active: false, ticket_field_ids: [] },
    adminCenterPath: "/admin/objects-rules/tickets/ticket-forms",
  },
  {
    ...base,
    key: "custom-statuses", label: "Status personalizados", group: "tickets", singular: "custom_status", collection: "custom_statuses", titleKey: "agent_label",
    active: { key: "active", on: true, off: false },
    endpoints: {
      list: "/api/v2/custom_statuses",
      show: "/api/v2/custom_statuses/{id}",
      create: "/api/v2/custom_statuses",
      update: "/api/v2/custom_statuses/{id}",
      delete: "/api/v2/custom_statuses/{id}",
    },
    columns: [idCol, { key: "agent_label", label: "Rótulo (agente)" }, { key: "end_user_label", label: "Rótulo (cliente)" }, { key: "status_category", label: "Categoria" }, activeCol, updatedCol],
    searchKeys: ["agent_label", "end_user_label", "status_category"],
    filters: [activeFilter, { key: "status_category", label: "Categoria", options: STATUS_CATEGORIES }],
    form: [
      { key: "status_category", label: "Categoria", type: "select", options: STATUS_CATEGORIES, createOnly: true },
      { key: "agent_label", label: "Rótulo (agente)", type: "text", required: true },
      { key: "end_user_label", label: "Rótulo (cliente)", type: "text", required: true },
      { key: "description", label: "Descrição (agente)", type: "textarea" },
      { key: "end_user_description", label: "Descrição (cliente)", type: "textarea" },
      activeField,
    ],
    template: { status_category: "pending", agent_label: "Novo status", end_user_label: "Novo status", active: true },
    adminCenterPath: "/admin/objects-rules/tickets/ticket-statuses",
    hint: "Só é possível excluir um status que não esteja em nenhum ticket não fechado. A categoria não muda depois de criada.",
  },
  {
    ...base,
    key: "tags", label: "Tags", group: "tickets", singular: "tag", collection: "tags", idKey: "name", titleKey: "name", paginate: "cursor",
    endpoints: { list: "/api/v2/tags?page[size]=100" },
    columns: [{ key: "name", label: "Tag" }, { key: "count", label: "Usos", kind: "count" }],
    searchKeys: ["name"], readOnly: true, canClone: false,
    adminCenterPath: "/admin/objects-rules/tickets/tags",
    hint: "Tags mais usadas nos últimos 60 dias. A lista é somente leitura; para alterar tags nos tickets, use a ferramenta em lote.",
  },

  // --- Pessoas ---
  {
    ...base,
    key: "users", label: "Usuários", group: "people", singular: "user", collection: "users", titleKey: "name", canClone: false,
    endpoints: {
      list: "/api/v2/users?per_page=100",
      show: "/api/v2/users/{id}",
      create: "/api/v2/users",
      update: "/api/v2/users/{id}",
    },
    columns: [idCol, { key: "name", label: "Nome" }, { key: "email", label: "E-mail" }, { key: "role", label: "Papel" }, { key: "suspended", label: "Suspenso", kind: "bool" }, updatedCol],
    searchKeys: ["name", "email"],
    form: [nameField, { key: "alias", label: "Apelido", type: "text" }, { key: "details", label: "Detalhes", type: "textarea" }, { key: "notes", label: "Notas", type: "textarea" }],
    template: { name: "", email: "", role: "end-user" },
    adminCenterPath: "/admin/people/team/members",
    hint: "Senhas nunca são exibidas nem alteradas por aqui.",
  },
  {
    ...base,
    key: "groups", label: "Grupos", group: "people", singular: "group", collection: "groups", titleKey: "name",
    endpoints: {
      list: "/api/v2/groups?per_page=100",
      show: "/api/v2/groups/{id}",
      create: "/api/v2/groups",
      update: "/api/v2/groups/{id}",
      delete: "/api/v2/groups/{id}",
    },
    columns: [idCol, { key: "name", label: "Nome" }, { key: "description", label: "Descrição" }, updatedCol],
    searchKeys: ["name", "description"],
    form: [nameField, descField],
    template: { name: "Novo grupo", description: "" },
    adminCenterPath: "/admin/people/team/groups",
  },
  {
    ...base,
    key: "organizations", label: "Organizações", group: "people", singular: "organization", collection: "organizations", titleKey: "name",
    endpoints: {
      list: "/api/v2/organizations?per_page=100",
      show: "/api/v2/organizations/{id}",
      create: "/api/v2/organizations",
      update: "/api/v2/organizations/{id}",
      delete: "/api/v2/organizations/{id}",
    },
    columns: [idCol, { key: "name", label: "Nome" }, { key: "domain_names", label: "Domínios" }, updatedCol],
    searchKeys: ["name", "domain_names", "details", "notes"],
    form: [nameField, { key: "details", label: "Detalhes", type: "textarea" }, { key: "notes", label: "Notas", type: "textarea" }],
    template: { name: "Nova organização" },
    adminCenterPath: "/admin/people/organizations",
  },
  {
    ...base,
    key: "user-fields", label: "Campos de usuário", group: "people", singular: "user_field", collection: "user_fields",
    active: { key: "active", on: true, off: false },
    endpoints: {
      list: "/api/v2/user_fields",
      show: "/api/v2/user_fields/{id}",
      create: "/api/v2/user_fields",
      update: "/api/v2/user_fields/{id}",
      delete: "/api/v2/user_fields/{id}",
      reorder: { path: "/api/v2/user_fields/reorder", bodyKey: "user_field_ids" },
    },
    columns: [idCol, { key: "title", label: "Título" }, { key: "key", label: "Chave" }, { key: "type", label: "Tipo" }, activeCol, { key: "position", label: "Posição", kind: "count" }],
    searchKeys: ["title", "key", "type"],
    filters: [activeFilter],
    form: [titleField, { key: "key", label: "Chave", type: "text", required: true, createOnly: true, help: "Letras, números e _. Usada em regras e placeholders." }, activeField, descField],
    template: { key: "novo_campo", type: "text", title: "Novo campo", active: true },
    adminCenterPath: "/admin/people/configuration/user_fields",
  },
  {
    ...base,
    key: "organization-fields", label: "Campos de organização", group: "people", singular: "organization_field", collection: "organization_fields",
    active: { key: "active", on: true, off: false },
    endpoints: {
      list: "/api/v2/organization_fields",
      show: "/api/v2/organization_fields/{id}",
      create: "/api/v2/organization_fields",
      update: "/api/v2/organization_fields/{id}",
      delete: "/api/v2/organization_fields/{id}",
      reorder: { path: "/api/v2/organization_fields/reorder", bodyKey: "organization_field_ids" },
    },
    columns: [idCol, { key: "title", label: "Título" }, { key: "key", label: "Chave" }, { key: "type", label: "Tipo" }, activeCol, { key: "position", label: "Posição", kind: "count" }],
    searchKeys: ["title", "key", "type"],
    filters: [activeFilter],
    form: [titleField, { key: "key", label: "Chave", type: "text", required: true, createOnly: true, help: "Letras, números e _. Usada em regras e placeholders." }, activeField, descField],
    template: { key: "novo_campo", type: "text", title: "Novo campo", active: true },
    adminCenterPath: "/admin/people/configuration/organization_fields",
  },
  {
    ...base,
    key: "roles", label: "Funções", group: "people", singular: "custom_role", collection: "custom_roles", titleKey: "name",
    endpoints: {
      list: "/api/v2/custom_roles",
      show: "/api/v2/custom_roles/{id}",
      create: "/api/v2/custom_roles",
      update: "/api/v2/custom_roles/{id}",
      delete: "/api/v2/custom_roles/{id}",
    },
    columns: [idCol, { key: "name", label: "Nome" }, { key: "description", label: "Descrição" }, { key: "team_member_count", label: "Membros", kind: "count" }, updatedCol],
    searchKeys: ["name", "description"],
    form: [nameField, descField],
    template: { name: "Nova função", description: "", configuration: {} },
    adminCenterPath: "/admin/people/team/roles",
    hint: "Funções personalizadas exigem plano Enterprise. Para criar uma, clone uma existente e ajuste as permissões.",
  },

  // --- Conta ---
  {
    ...base,
    key: "brands", label: "Marcas", group: "account", singular: "brand", collection: "brands", titleKey: "name",
    active: { key: "active", on: true, off: false },
    endpoints: {
      list: "/api/v2/brands",
      show: "/api/v2/brands/{id}",
      update: "/api/v2/brands/{id}",
    },
    columns: [idCol, { key: "name", label: "Nome" }, { key: "subdomain", label: "Subdomínio" }, activeCol, { key: "default", label: "Padrão", kind: "bool" }],
    searchKeys: ["name", "subdomain"],
    filters: [activeFilter],
    form: [
      nameField,
      { key: "subdomain", label: "Subdomínio do Help Center", type: "text", required: true, help: "Mudar o subdomínio muda os endereços do Help Center e os links já publicados." },
      { key: "signature_template", label: "Assinatura", type: "textarea" },
      activeField,
    ],
    canClone: false,
    adminCenterPath: "/admin/account/brand_management/brands",
  },
  {
    ...base,
    key: "support-addresses", label: "Endereços de suporte", group: "account", singular: "recipient_address", collection: "recipient_addresses", titleKey: "email",
    endpoints: {
      list: "/api/v2/recipient_addresses?per_page=100",
      show: "/api/v2/recipient_addresses/{id}",
      create: "/api/v2/recipient_addresses",
      update: "/api/v2/recipient_addresses/{id}",
      delete: "/api/v2/recipient_addresses/{id}",
    },
    columns: [
      idCol, { key: "email", label: "E-mail" }, { key: "name", label: "Nome" }, { key: "default", label: "Padrão", kind: "bool" },
      { key: "forwarding_status", label: "Encaminhamento" }, { key: "spf_status", label: "SPF" }, { key: "domain_verification_status", label: "Domínio" },
    ],
    searchKeys: ["email", "name"],
    form: [
      { key: "email", label: "E-mail", type: "text", required: true, createOnly: true },
      { key: "name", label: "Nome", type: "text" },
      { key: "default", label: "Endereço padrão", type: "boolean" },
    ],
    template: { email: "", name: "Suporte" },
    canClone: false,
    adminCenterPath: "/admin/channels/talk_and_email/email",
    hint: "O e-mail não muda depois de criado. Endereços externos só funcionam depois de verificados no Admin Center.",
  },
  {
    ...base,
    key: "dynamic-content", label: "Conteúdo dinâmico", group: "account", singular: "item", collection: "items", titleKey: "name",
    endpoints: {
      list: "/api/v2/dynamic_content/items?per_page=100",
      show: "/api/v2/dynamic_content/items/{id}",
      create: "/api/v2/dynamic_content/items",
      update: "/api/v2/dynamic_content/items/{id}",
      delete: "/api/v2/dynamic_content/items/{id}",
    },
    columns: [idCol, { key: "name", label: "Nome" }, { key: "placeholder", label: "Placeholder" }, { key: "outdated", label: "Desatualizado", kind: "bool" }, updatedCol],
    searchKeys: ["name", "placeholder"],
    form: [nameField],
    template: { name: "", variants: [] },
    adminCenterPath: "/admin/workspaces/agent-workspace/dynamic_content",
    hint: "Renomear um item não muda o placeholder já usado nas regras.",
  },
  {
    ...base,
    key: "webhooks", label: "Webhooks", group: "account", singular: "webhook", collection: "webhooks", titleKey: "name", paginate: "cursor",
    active: { key: "status", on: "active", off: "inactive" },
    updateMethod: "PATCH",
    endpoints: {
      list: "/api/v2/webhooks?page[size]=100",
      show: "/api/v2/webhooks/{id}",
      create: "/api/v2/webhooks",
      update: "/api/v2/webhooks/{id}",
      delete: "/api/v2/webhooks/{id}",
    },
    columns: [{ key: "id", label: "ID", kind: "id" }, { key: "name", label: "Nome" }, { key: "endpoint", label: "Endpoint" }, { key: "status", label: "Status" }, { key: "http_method", label: "Método" }],
    searchKeys: ["name", "endpoint", "description"],
    filters: [{ key: "status", label: "Status", options: [{ value: "active", label: "Ativos" }, { value: "inactive", label: "Inativos" }] }],
    form: [nameField, { key: "endpoint", label: "Endpoint (https)", type: "text", required: true }, { key: "http_method", label: "Método", type: "select", options: ["POST", "GET", "PUT", "PATCH", "DELETE"].map((v) => ({ value: v, label: v })) }],
    template: { name: "Novo webhook", endpoint: "https://example.com/hook", http_method: "POST", request_format: "json", status: "inactive" },
    canClone: false,
    adminCenterPath: "/admin/apps-integrations/webhooks/webhooks",
    hint: "Credenciais, cabeçalhos e segredos aparecem como [redacted] e nunca são guardados no histórico.",
  },
  {
    ...base,
    key: "audit", label: "Auditoria", group: "account", singular: "audit_log", collection: "audit_logs", titleKey: "action", paginate: "cursor",
    endpoints: { list: "/api/v2/audit_logs?page[size]=100&sort=-created_at" },
    columns: [
      { key: "created_at", label: "Quando", kind: "date" }, { key: "actor_name", label: "Autor" }, { key: "action", label: "Ação" },
      { key: "source_label", label: "Origem" }, { key: "change_description", label: "Descrição" },
    ],
    searchKeys: ["actor_name", "action", "source_label", "change_description"], readOnly: true, canClone: false,
    adminCenterPath: "/admin/account/security/audit_log",
    hint: "Mostra as 300 entradas mais recentes. Exige plano com log de auditoria.",
  },
];

export const RESOURCE_BY_KEY = new Map(RESOURCES.map((r) => [r.key, r]));
export const getResource = (key: string) => RESOURCE_BY_KEY.get(key);

export const resourcePath = (def: ResourceDef, template: string | undefined, id?: string) =>
  (template ?? "").replace("{id}", encodeURIComponent(id ?? ""));

/** Campos que nunca devem ser reenviados numa escrita (somente leitura na Zendesk). */
export const READONLY_KEYS = ["placeholder", "outdated", "forwarding_status", "spf_status", "cname_status", "dns_results", "domain_verification_status", "domain_verification_code", "help_center_state", "created_by", "updated_by", "id", "url", "role_type", "team_member_count", "created_at", "updated_at", "default_count", "usage_1h", "usage_24h", "usage_7d", "usage_30d"];
