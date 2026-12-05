import { notFound } from "next/navigation";
import { Showcase } from "./showcase";

// Só em development.
export default function DevUiPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return (
    <main className="grid min-h-screen lg:grid-cols-2">
      <div className="light bg-bg p-6 text-text">
        <h2 className="mb-6 text-lg font-bold">Claro</h2>
        <Showcase />
      </div>
      <div className="dark bg-bg p-6 text-text">
        <h2 className="mb-6 text-lg font-bold">Escuro</h2>
        <Showcase />
      </div>
    </main>
  );
}
