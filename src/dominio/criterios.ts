/** Compara las normas citadas en un hallazgo con las fuentes de criterio registradas en la auditoría. */
const TIPOS = 'ley|decreto(?: ley| legislativo| reglamentario)?|resoluci[oó]n(?: org[aá]nica| reglamentaria)?|acuerdo|ordenanza|circular|sentencia|directiva';
const PATRON = new RegExp(`\\b(${TIPOS})\\s+(?:n(?:o|ro|[uú]mero)?\\.?\\s*|n°\\s*)?([a-z]{0,2}-?\\d[\\d.]*)(?:\\s*(?:de|del|/)\\s*(?:\\d{1,2}\\s+de\\s+[a-z]+\\s+de\\s+)?(\\d{4}))?`, 'gi');

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '');

export function normasCitadas(texto: string): { texto: string; clave: string }[] {
  const vistas = new Map<string, string>();
  for (const m of texto.matchAll(PATRON)) {
    // "Decreto Ley 403" y "Decreto 403" son la misma norma.
    const tipo = sinTildes(m[1].toLowerCase()).split(' ')[0];
    const numero = m[2].replace(/\./g, '').replace(/^0+/, '').toLowerCase();
    const clave = `${tipo} ${numero}${m[3] ? ` ${m[3]}` : ''}`;
    if (!vistas.has(clave)) vistas.set(clave, m[0].trim().replace(/\.$/, ''));
  }
  if (/constituci[oó]n\s+pol[ií]tica/i.test(texto)) vistas.set('constitucion', 'Constitución Política');
  return [...vistas].map(([clave, t]) => ({ clave, texto: t }));
}

/** Si una de las dos citas omite el año, se comparan solo tipo y número. */
const misma = (a: string, b: string) => a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);

export function verificarCriterio(criterio: string, fuentes: string[]) {
  const registradas = fuentes.flatMap((f) => normasCitadas(f));
  const citadas = normasCitadas(criterio);
  return {
    citadas: citadas.map((c) => c.texto),
    sinRegistrar: citadas.filter((c) => !registradas.some((r) => misma(r.clave, c.clave))).map((c) => c.texto),
    sinNorma: Boolean(criterio.trim()) && citadas.length === 0,
  };
}
