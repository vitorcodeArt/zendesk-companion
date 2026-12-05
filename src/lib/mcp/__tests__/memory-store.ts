import type { AuthCodeRec, ClientRec, NewToken, OAuthStore, TokenRec } from "../store";

/** Implementação em memória do OAuthStore, para testes. */
export class MemoryStore implements OAuthStore {
  clients = new Map<string, ClientRec>();
  codes = new Map<string, AuthCodeRec>();
  tokens: TokenRec[] = [];
  private n = 0;

  async countClients() { return this.clients.size; }
  async createClient(c: Omit<ClientRec, "createdAt">) { this.clients.set(c.clientId, { ...c, createdAt: new Date() }); }
  async getClient(id: string) { return this.clients.get(id) ?? null; }
  async createAuthCode(c: Omit<AuthCodeRec, "usedAt">) { this.codes.set(c.codeHash, { ...c, usedAt: null }); }
  async consumeAuthCode(hash: string) {
    const c = this.codes.get(hash);
    if (!c || c.usedAt) return null;
    c.usedAt = new Date();
    return { ...c };
  }
  async createToken(t: NewToken) {
    const rec: TokenRec = { ...t, id: `t${++this.n}`, revokedAt: null, lastUsedAt: null, createdAt: t.createdAt ?? new Date() };
    this.tokens.push(rec);
    return rec;
  }
  async findByAccessHash(h: string) { return this.tokens.find((t) => t.accessHash === h) ?? null; }
  async findByRefreshHash(h: string) { return this.tokens.find((t) => t.refreshHash === h) ?? null; }
  async revokeIfActive(id: string) {
    const t = this.tokens.find((x) => x.id === id);
    if (!t || t.revokedAt) return false;
    t.revokedAt = new Date();
    return true;
  }
  async revokeAllFor(clientId: string, userId: string) {
    for (const t of this.tokens) if (t.clientId === clientId && t.userId === userId && !t.revokedAt) t.revokedAt = new Date();
  }
  async touch(id: string, at: Date) {
    const t = this.tokens.find((x) => x.id === id);
    if (t) t.lastUsedAt = at;
  }
}
