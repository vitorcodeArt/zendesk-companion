/** Sugestão (nunca vínculo automático) da instância de um cliente pelo nome da organização. */
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

function distance(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

export function suggestInstance(organizationName: string, instances: { id: string; subdomain: string }[]): string | null {
  const names = [norm(organizationName), norm(organizationName.trim().split(/\s+/)[0] ?? "")].filter((n) => n.length >= 4);
  let best: { id: string; score: number } | null = null;
  for (const i of instances) {
    const sub = norm(i.subdomain);
    if (sub.length < 4) continue;
    for (const name of names) {
      // 0 = igual; 1 = um contém o outro; 2/3 = até duas letras de diferença
      const d = distance(name, sub);
      const score = d === 0 ? 0 : sub.includes(name) || name.includes(sub) ? 1 : d <= 2 && Math.min(name.length, sub.length) >= 6 ? 1 + d : null;
      if (score !== null && (!best || score < best.score)) best = { id: i.id, score };
    }
  }
  return best?.id ?? null;
}
