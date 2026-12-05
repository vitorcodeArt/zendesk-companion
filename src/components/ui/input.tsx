import type { InputHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

const field =
  "min-h-11 w-full rounded-lg border border-line bg-surface px-3 text-base text-text placeholder:text-muted sm:text-sm " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sel-ring";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(field, className)} {...props} />;
}

/** Input com sufixo fixo (ex.: ".zendesk.com"). */
export function SuffixInput({ suffix, className, ...props }: InputHTMLAttributes<HTMLInputElement> & { suffix: string }) {
  return (
    <div className="flex min-h-11 items-stretch rounded-lg border border-line bg-surface focus-within:ring-2 focus-within:ring-sel-ring">
      <input
        className={cn("min-w-0 flex-1 bg-transparent px-3 text-base text-text placeholder:text-muted focus-visible:outline-none sm:text-sm", className)}
        {...props}
      />
      <span className="flex items-center rounded-r-lg border-l border-line bg-surface-2 px-3 text-sm text-muted select-none">
        {suffix}
      </span>
    </div>
  );
}

export function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-text">{label}</label>
      {children}
    </div>
  );
}
