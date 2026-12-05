import { z } from "zod";
import { ZendeskAuthType } from "@/generated/prisma/enums";

export const apiTokenInputSchema = z.object({
  subdomain: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]+$/, "Subdomínio inválido (use letras minúsculas, números e hífen)"),
  email: z.string().trim().email("E-mail inválido"),
  token: z.string().trim().min(1, "Informe o token"),
});

export type ConnectionCredentialsInput = {
  authType: ZendeskAuthType;
  accessTokenEnc?: string | null;
  apiEmail?: string | null;
  apiTokenEnc?: string | null;
};

/** OAUTH exige accessTokenEnc; API_TOKEN exige apiEmail + apiTokenEnc. */
export function assertValidCredentials(c: ConnectionCredentialsInput): void {
  if (c.authType === ZendeskAuthType.OAUTH) {
    if (!c.accessTokenEnc) throw new Error("Conexão OAuth exige accessTokenEnc");
  } else if (!c.apiEmail || !c.apiTokenEnc) {
    throw new Error("Conexão API_TOKEN exige apiEmail e apiTokenEnc");
  }
}
