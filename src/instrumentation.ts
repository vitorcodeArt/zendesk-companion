/** Roda uma vez no boot do servidor: falha cedo e com mensagem clara se a configuração estiver incompleta. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // O build não tem (nem precisa ter) todos os segredos de runtime em todos os ambientes.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { validateEnv } = await import("@/lib/env");
  validateEnv();
}
