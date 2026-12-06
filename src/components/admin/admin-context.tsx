"use client";

import { createContext, useContext } from "react";

export type AdminInstance = {
  connectionId: string;
  subdomain: string;
  readOnly: boolean;
  /** Id do usuário na Zendesk (restrição "só eu"). */
  zendeskUserId: string | null;
};

const Ctx = createContext<AdminInstance | null>(null);
export const AdminProvider = Ctx.Provider;

export function useAdmin(): AdminInstance {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAdmin precisa do AdminProvider");
  return v;
}
