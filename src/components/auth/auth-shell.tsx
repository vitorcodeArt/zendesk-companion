import type { ReactNode } from "react";
import { LuCalendar, LuClock, LuListChecks, LuSparkles } from "react-icons/lu";

const benefits = [
  { icon: LuClock, title: "SLA em tempo real", text: "Contagem regressiva de cada ticket e alerta antes de estourar." },
  { icon: LuCalendar, title: "Aderência com o cliente", text: "Quantos dias você está sem responder cada cliente." },
  { icon: LuSparkles, title: "Claude com o contexto do ticket", text: "Rascunhos de resposta a partir das suas notas e soluções." },
];

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-wrap">
      <section className="flex flex-[1_1_420px] flex-col gap-6 bg-header px-6 py-6 text-white md:p-[50px]">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-lg bg-white text-header">
            <LuListChecks aria-hidden className="size-6" />
          </span>
          <span className="text-lg font-bold">Zendesk Companion</span>
        </div>

        <div className="flex flex-col justify-center gap-8 md:flex-1">
          <h1 className="max-w-lg text-2xl leading-tight font-extrabold md:text-[40px] md:leading-[1.1]">
            Seus tickets, SLAs e o Claude no mesmo lugar.
          </h1>
          <ul className="hidden max-w-md space-y-4 md:block">
            {benefits.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.12]">
                  <Icon aria-hidden className="size-[18px]" />
                </span>
                <div>
                  <p className="font-semibold">{title}</p>
                  <p className="text-sm text-header-muted">{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="hidden text-xs text-header-muted md:block">Web e celular · Instale como app no seu navegador</p>
      </section>

      <section className="flex flex-[1_1_420px] items-center justify-center bg-bg p-6 md:p-12">
        <div className="w-full max-w-[440px] rounded-2xl border border-line bg-surface p-6 shadow-sm md:p-9">{children}</div>
      </section>
    </main>
  );
}
