"use client";

import type { ReactNode } from "react";
import { useFormStatus } from "react-dom";
import { LuLoaderCircle } from "react-icons/lu";
import { Button, type ButtonProps } from "./button";

export function SubmitButton({ children, ...props }: ButtonProps & { children: ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending || props.disabled} {...props}>
      {pending && <LuLoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </Button>
  );
}
