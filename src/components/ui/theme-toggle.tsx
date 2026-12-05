"use client";

import { useSyncExternalStore } from "react";
import { useTheme } from "next-themes";
import { LuMoon, LuSun } from "react-icons/lu";
import { Button } from "./button";

const subscribe = () => () => {};

export function ThemeToggle({ onDark = false }: { onDark?: boolean }) {
  const { resolvedTheme, setTheme } = useTheme();
  // evita mismatch de hidratação: tema real só existe no client
  const mounted = useSyncExternalStore(subscribe, () => true, () => false);
  const isDark = mounted && resolvedTheme === "dark";
  return (
    <Button
      variant={onDark ? "onDark" : "outline"}
      size="sm"
      className="max-sm:min-w-11"
      aria-label={isDark ? "Mudar para tema claro" : "Mudar para tema escuro"}
      onClick={() => setTheme(isDark ? "light" : "dark")}
    >
      {isDark ? <LuSun aria-hidden className="size-4" /> : <LuMoon aria-hidden className="size-4" />}
    </Button>
  );
}
