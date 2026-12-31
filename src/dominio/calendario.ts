/** Días hábiles de Colombia: lunes a viernes, sin festivos (Ley 51 de 1983). Fechas como AAAA-MM-DD. */
const DIA = 86_400_000;
const aFecha = (t: number) => new Date(t).toISOString().slice(0, 10);

function pascua(a: number): number {
  const g = a % 19, c = Math.floor(a / 100), d = a % 100;
  const h = (19 * g + c - Math.floor(c / 4) - Math.floor((c - Math.floor((c + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (c % 4) + 2 * Math.floor(d / 4) - h - (d % 4)) % 7;
  const m = Math.floor((g + 11 * h + 22 * l) / 451);
  const s = h + l - 7 * m + 114;
  return Date.UTC(a, Math.floor(s / 31) - 1, (s % 31) + 1);
}

const cache = new Map<number, Set<string>>();
export function festivos(a: number): Set<string> {
  const listos = cache.get(a);
  if (listos) return listos;
  const lunes = (t: number) => t + ((8 - new Date(t).getUTCDay()) % 7) * DIA;
  const dia = (m: number, d: number) => Date.UTC(a, m - 1, d);
  const p = pascua(a);
  const todos = [
    dia(1, 1), dia(5, 1), dia(7, 20), dia(8, 7), dia(12, 8), dia(12, 25),
    ...[dia(1, 6), dia(3, 19), dia(6, 29), dia(8, 15), dia(10, 12), dia(11, 1), dia(11, 11)].map(lunes),
    p - 3 * DIA, p - 2 * DIA, p + 43 * DIA, p + 64 * DIA, p + 71 * DIA,
  ];
  const r = new Set(todos.map(aFecha));
  cache.set(a, r);
  return r;
}

export function sumarHabiles(desde: string, dias: number): string {
  let t = Date.parse(desde);
  for (let faltan = dias; faltan > 0; ) {
    t += DIA;
    const d = new Date(t);
    if (d.getUTCDay() % 6 !== 0 && !festivos(d.getUTCFullYear()).has(aFecha(t))) faltan--;
  }
  return aFecha(t);
}

/** Fecha de hoy en Colombia (UTC-5 todo el año). */
export const hoyColombia = () => aFecha(Date.now() - 5 * 3_600_000);
