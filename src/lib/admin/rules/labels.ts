/** Rótulos em português dos campos, operadores e valores mais comuns; o resto usa o título vindo da Zendesk. */
export const FIELD_LABELS: Record<string, string> = {
  status: "o status", priority: "a prioridade", type: "o tipo", group_id: "o grupo", assignee_id: "o atribuído",
  requester_id: "o solicitante", organization_id: "a organização", current_tags: "a tag", via_id: "o canal",
  current_via_id: "o canal da atualização", brand_id: "a marca", ticket_form_id: "o formulário", custom_status_id: "o status do ticket",
  locale_id: "o idioma", satisfaction_score: "a satisfação", requester_role: "o papel do solicitante", recipient: "o destinatário",
  update_type: "o ticket", role: "o usuário atual", comment_is_public: "o comentário", ticket_is_public: "a privacidade do ticket",
  subject_includes_word: "o assunto", comment_includes_word: "o comentário", description_includes_word: "a descrição",
  reopens: "o número de reaberturas", replies: "o número de respostas", in_business_hours: "dentro do horário útil",
  NEW: "as horas desde a criação", OPEN: "as horas desde que foi aberto", PENDING: "as horas em pendente",
  SOLVED: "as horas desde resolvido", CLOSED: "as horas desde fechado", assigned_at: "as horas desde a atribuição",
  updated_at: "as horas sem atualização", requester_updated_at: "as horas desde a atualização do solicitante",
  assignee_updated_at: "as horas desde a atualização do atribuído", due_date: "as horas desde o vencimento",
  until_due_date: "as horas até o vencimento",
};

export const OPERATOR_LABELS: Record<string, string> = {
  is: "é", is_not: "não é", less_than: "é menor que", greater_than: "é maior que", includes: "contém", not_includes: "não contém",
  changed: "mudou", not_changed: "não mudou", value: "mudou para", value_previous: "mudou de", not_value: "não mudou para",
  not_value_previous: "não mudou de", present: "está preenchido", not_present: "está vazio",
  includes_string: "contém o texto", not_includes_string: "não contém o texto", is_business_hours: "é (horas úteis)",
  less_than_business_hours: "é menor que (horas úteis)", greater_than_business_hours: "é maior que (horas úteis)",
};

export const VALUE_LABELS: Record<string, Record<string, string>> = {
  status: { new: "Novo", open: "Aberto", pending: "Pendente", hold: "Em espera", solved: "Resolvido", closed: "Fechado" },
  priority: { low: "Baixa", normal: "Normal", high: "Alta", urgent: "Urgente" },
  update_type: { Create: "criado", Change: "atualizado" },
  role: { end_user: "o cliente", agent: "um agente" },
  ticket_is_public: { public: "pública", private: "privada" },
  comment_is_public: { true: "público", false: "interno", requester_can_see_comment: "visível ao solicitante", not_relevant: "presente" },
  type: { question: "Pergunta", incident: "Incidente", problem: "Problema", task: "Tarefa" },
};

export const SPECIAL_VALUES: Record<string, string> = {
  "": "nenhum", current_user: "o usuário atual", requester_id: "o solicitante", assignee_id: "o atribuído",
  all_agents: "todos os agentes", group_id: "o grupo do ticket",
};
