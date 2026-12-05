import { prisma } from "@/lib/db";

export type ClientRec = { clientId: string; secretHash: string | null; name: string; redirectUris: string[]; createdAt: Date };
export type AuthCodeRec = {
  codeHash: string; clientId: string; userId: string; redirectUri: string; codeChallenge: string;
  scope: string; resource: string; expiresAt: Date; usedAt: Date | null;
};
export type TokenRec = {
  id: string; accessHash: string; refreshHash: string; clientId: string; userId: string; scope: string;
  expiresAt: Date; refreshExpiresAt: Date; revokedAt: Date | null; lastUsedAt: Date | null; createdAt: Date;
};
export type NewToken = Omit<TokenRec, "id" | "revokedAt" | "lastUsedAt" | "createdAt"> & { createdAt?: Date };

/** Persistência do authorization server. Em produção é o Prisma; nos testes, uma versão em memória. */
export interface OAuthStore {
  countClients(): Promise<number>;
  createClient(c: Omit<ClientRec, "createdAt">): Promise<void>;
  getClient(clientId: string): Promise<ClientRec | null>;
  createAuthCode(c: Omit<AuthCodeRec, "usedAt">): Promise<void>;
  /** Marca o code como usado de forma atômica; devolve o registro só para quem "ganhou" (uso único). */
  consumeAuthCode(codeHash: string): Promise<AuthCodeRec | null>;
  createToken(t: NewToken): Promise<TokenRec>;
  findByAccessHash(h: string): Promise<TokenRec | null>;
  findByRefreshHash(h: string): Promise<TokenRec | null>;
  /** Revoga se ainda ativo; true só para quem efetivamente revogou (evita refresh duplicado). */
  revokeIfActive(id: string): Promise<boolean>;
  revokeAllFor(clientId: string, userId: string): Promise<void>;
  touch(id: string, at: Date): Promise<void>;
}

export const prismaStore: OAuthStore = {
  countClients: () => prisma.mcpClient.count(),
  async createClient(c) {
    await prisma.mcpClient.create({ data: c });
  },
  getClient: (clientId) => prisma.mcpClient.findUnique({ where: { clientId } }),
  async createAuthCode(c) {
    await prisma.mcpAuthCode.create({ data: c });
  },
  async consumeAuthCode(codeHash) {
    const claimed = await prisma.mcpAuthCode.updateMany({ where: { codeHash, usedAt: null }, data: { usedAt: new Date() } });
    if (claimed.count !== 1) return null;
    return prisma.mcpAuthCode.findUnique({ where: { codeHash } });
  },
  createToken: (t) => prisma.mcpToken.create({ data: t }),
  findByAccessHash: (accessHash) => prisma.mcpToken.findUnique({ where: { accessHash } }),
  findByRefreshHash: (refreshHash) => prisma.mcpToken.findUnique({ where: { refreshHash } }),
  async revokeIfActive(id) {
    const r = await prisma.mcpToken.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });
    return r.count === 1;
  },
  async revokeAllFor(clientId, userId) {
    await prisma.mcpToken.updateMany({ where: { clientId, userId, revokedAt: null }, data: { revokedAt: new Date() } });
  },
  async touch(id, at) {
    await prisma.mcpToken.update({ where: { id }, data: { lastUsedAt: at } });
  },
};
