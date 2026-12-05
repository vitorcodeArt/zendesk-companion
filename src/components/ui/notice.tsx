import type { ReactNode } from "react";
import { LuInfo } from "react-icons/lu";

export function InfoNotice({ children }: { children: ReactNode }) {
  return (
    <p className="flex gap-2 rounded-lg bg-info-bg p-3 text-sm text-info-fg">
      <LuInfo aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>{children}</span>
    </p>
  );
}
