/** Intervalos da agenda: minutos desde domingo 00:00 (referência de Schedules). */
export type Interval = { start_time: number; end_time: number };
export type DayInterval = { day: number; start: string; end: string };

export const DAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const DAY = 1440;

const hhmm = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const minutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

export function toDayInterval(i: Interval): DayInterval {
  const day = Math.floor(i.start_time / DAY) % 7;
  const base = Math.floor(i.start_time / DAY) * DAY;
  return { day, start: hhmm(i.start_time - base), end: hhmm(i.end_time - base) };
}

/** Fim "00:00" significa meia-noite do fim do dia. */
export function fromDayInterval(d: DayInterval): Interval {
  const start = minutes(d.start);
  const end = minutes(d.end) || DAY;
  return { start_time: d.day * DAY + start, end_time: d.day * DAY + end };
}

export function intervalErrors(intervals: Interval[]): string[] {
  const errors = new Set<string>();
  const sorted = [...intervals].sort((a, b) => a.start_time - b.start_time);
  sorted.forEach((i, n) => {
    const day = DAYS[toDayInterval(i).day];
    if (i.end_time <= i.start_time) errors.add(`${day}: o fim precisa ser depois do início.`);
    if (n > 0 && i.start_time < sorted[n - 1].end_time) errors.add(`${day}: há intervalos sobrepostos.`);
  });
  return [...errors];
}
