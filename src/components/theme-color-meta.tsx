"use client";

import { useEffect } from "react";
import { useTheme } from "next-themes";

const COLORS = { light: "#F5F5F5", dark: "#191919" } as const;

/**
 * Mantém <meta name="theme-color"> alinhado ao tema escolhido (inclusive o manual,
 * que `prefers-color-scheme` não enxerga).
 */
export function ThemeColorMeta() {
  const { resolvedTheme } = useTheme();
  useEffect(() => {
    if (!resolvedTheme) return;
    const color = resolvedTheme === "dark" ? COLORS.dark : COLORS.light;
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((m) => {
      m.removeAttribute("media");
      m.content = color;
    });
  }, [resolvedTheme]);
  return null;
}
