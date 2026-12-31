import type { Contrato } from '../entities';
import type { Valores } from './parametros';
import { riesgoFiscalDe } from './riesgosFiscales';

export type DatosContrato = Pick<Contrato,
  'numero' | 'contratista' | 'nitContratista' | 'objeto' | 'modalidad' | 'valorInicial' | 'adiciones' | 'pagado' | 'avance' | 'fecha' | 'supervisor'>;
export interface Alerta { regla: string; gravedad: 'Alta' | 'Media'; detalle: string; contratos: string[]; /** Punto relacionado del catálogo de Función Pública. */ punto?: number; riesgo?: string; }

/** Qué punto del catálogo conviene revisar ante cada señal. Es una relación propia, para orientar. */
const PUNTO: Record<string, number> = {
  'Adición por encima del tope': 29, 'Pago mayor al valor del contrato': 30, 'Pagos por delante del avance': 33,
  'Sin supervisor registrado': 23, 'Concentración en un contratista': 17, 'Posible fraccionamiento': 17,
};

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

/** Señales para orientar la revisión. Ninguna prueba por sí sola una irregularidad. */
export function analizarContratos(lista: DatosContrato[], p: Valores): Alerta[] {
  const alertas: Alerta[] = [];
  for (const c of lista) {
    const total = c.valorInicial + c.adiciones;
    const una = (regla: string, gravedad: Alerta['gravedad'], detalle: string) =>
      alertas.push({ regla, gravedad, detalle, contratos: [c.numero] });
    if (c.valorInicial > 0 && c.adiciones > (c.valorInicial * p.topeAdicion) / 100) {
      una('Adición por encima del tope', 'Alta',
        `Las adiciones son el ${Math.round((c.adiciones / c.valorInicial) * 100)}% del valor inicial. El tope es ${p.topeAdicion}% (Ley 80 de 1993, art. 40), medido en salarios mínimos.`);
    }
    if (c.pagado > total) una('Pago mayor al valor del contrato', 'Alta', `Se pagaron ${pesos(c.pagado)} y el contrato vale ${pesos(total)}.`);
    const pagadoPct = total > 0 ? (c.pagado / total) * 100 : 0;
    if (c.pagado <= total && pagadoPct - c.avance > p.brechaPago) {
      una('Pagos por delante del avance', 'Media', `Pagado: ${Math.round(pagadoPct)}%. Avance reportado: ${Math.round(c.avance)}%.`);
    }
    if (!c.supervisor.trim()) una('Sin supervisor registrado', 'Media', 'No hay supervisor o interventor en los datos (Ley 1474 de 2011, art. 83).');
  }

  const porContratista = new Map<string, DatosContrato[]>();
  for (const c of lista) {
    const k = c.nitContratista.replace(/\D/g, '') || sinTildes(c.contratista);
    if (k) porContratista.set(k, [...(porContratista.get(k) ?? []), c]);
  }
  const totalGeneral = lista.reduce((s, c) => s + c.valorInicial + c.adiciones, 0);
  for (const grupo of porContratista.values()) {
    const valor = grupo.reduce((s, c) => s + c.valorInicial + c.adiciones, 0);
    if (porContratista.size > 2 && grupo.length > 1 && totalGeneral > 0 && (valor / totalGeneral) * 100 > p.topeConcentracion) {
      alertas.push({
        regla: 'Concentración en un contratista', gravedad: 'Media', contratos: grupo.map((c) => c.numero),
        detalle: `${grupo[0].contratista} reúne el ${Math.round((valor / totalGeneral) * 100)}% del valor contratado.`,
      });
    }
    // Fraccionamiento: mismo contratista y mismo objeto, sin licitación, en una ventana corta.
    const porObjeto = new Map<string, DatosContrato[]>();
    for (const c of grupo) {
      if (!c.fecha || !c.objeto?.trim() || /licitaci/.test(sinTildes(c.modalidad))) continue;
      const k = sinTildes(c.objeto).replace(/[\d\W_]+/g, ' ').trim();
      if (k) porObjeto.set(k, [...(porObjeto.get(k) ?? []), c]);
    }
    for (const iguales of porObjeto.values()) {
      const orden = [...iguales].sort((a, b) => a.fecha.localeCompare(b.fecha));
      const marcados = new Set<DatosContrato>();
      for (let i = 1; i < orden.length; i++) {
        if ((Date.parse(orden[i].fecha) - Date.parse(orden[i - 1].fecha)) / 86_400_000 <= p.diasFraccion) {
          marcados.add(orden[i - 1]).add(orden[i]);
        }
      }
      if (marcados.size) {
        const m = [...marcados];
        alertas.push({
          regla: 'Posible fraccionamiento', gravedad: 'Alta', contratos: m.map((c) => c.numero),
          detalle: `${m.length} contratos con ${m[0].contratista} por el mismo objeto en menos de ${p.diasFraccion} días entre uno y otro. Suman ${pesos(m.reduce((s, c) => s + c.valorInicial, 0))}.`,
        });
      }
    }
  }
  return alertas
    .map((a) => ({ ...a, punto: PUNTO[a.regla], riesgo: riesgoFiscalDe(PUNTO[a.regla]) }))
    .sort((a, b) => a.gravedad.localeCompare(b.gravedad));
}

// ---------- Carga desde CSV ----------
/** Acepta $1.500.000, 1.500.000,50 y 1500000.50 */
export function leerNumero(v: string): number {
  let s = v.replace(/[$\s%]/g, '');
  if (!s) return 0;
  const punto = s.lastIndexOf('.');
  const coma = s.lastIndexOf(',');
  if (punto >= 0 && coma >= 0) s = punto > coma ? s.replace(/,/g, '') : s.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  else if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, '');
  else s = s.replace(',', '.');
  return Number(s);
}

export function leerFecha(v: string): string | null {
  const s = v.trim().split(/[ T]/)[0];
  if (!s) return '';
  let m = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(s);
  if (!m) {
    const d = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(s);
    if (d) m = [d[0], d[3], d[2], d[1]] as unknown as RegExpExecArray;
  }
  if (!m) return null;
  const f = `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  const t = Date.parse(f);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(f) ? f : null;
}

export function leerCsv(texto: string): string[][] {
  const t = texto.replace(/^\uFEFF/, '');
  const primera = t.split(/\r?\n/, 1)[0];
  const sep = [';', '\t', ','].reduce((a, b) => (primera.split(b).length > primera.split(a).length ? b : a));
  const filas: string[][] = [];
  let fila: string[] = [], campo = '', comillas = false;
  const cerrar = () => { fila.push(campo); campo = ''; };
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (comillas) {
      if (c === '"' && t[i + 1] === '"') { campo += '"'; i++; } else if (c === '"') comillas = false; else campo += c;
    } else if (c === '"' && !campo) comillas = true;
    else if (c === sep) cerrar();
    else if (c === '\n') { cerrar(); filas.push(fila); fila = []; } else if (c !== '\r') campo += c;
  }
  if (campo || fila.length) { cerrar(); filas.push(fila); }
  return filas.filter((f) => f.some((x) => x.trim()));
}

const COLUMNAS: Record<string, string[]> = {
  numero: ['numero', 'numero contrato', 'numero del contrato', 'no contrato', 'contrato', 'codigo contrato'],
  contratista: ['contratista', 'nombre contratista', 'nombre del contratista', 'proveedor'],
  nitContratista: ['nit contratista', 'nit', 'cedula nit', 'identificacion contratista', 'documento contratista'],
  objeto: ['objeto', 'objeto contrato', 'objeto del contrato'],
  modalidad: ['modalidad', 'modalidad de seleccion', 'modalidad seleccion', 'modalidad contratacion'],
  valorInicial: ['valor inicial', 'valor', 'valor contrato', 'valor del contrato', 'valor inicial contrato'],
  adiciones: ['adiciones', 'valor adiciones', 'valor adicion', 'adicion'],
  pagado: ['pagado', 'valor pagado', 'pagos', 'valor pagos'],
  avance: ['avance', 'avance fisico', 'porcentaje avance', 'ejecucion'],
  fecha: ['fecha', 'fecha suscripcion', 'fecha de suscripcion', 'fecha firma', 'fecha inicio'],
  supervisor: ['supervisor', 'interventor', 'nombre supervisor', 'supervisor o interventor'],
};
const LARGOS: Record<string, number> = { numero: 100, contratista: 200, nitContratista: 30, objeto: 5000, modalidad: 80, supervisor: 200 };

export function importarContratos(texto: string): { contratos: DatosContrato[]; errores: string[] } {
  const [titulos, ...filas] = leerCsv(texto);
  if (!titulos) return { contratos: [], errores: ['El archivo está vacío'] };
  const limpios = titulos.map((t) => sinTildes(t).replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim());
  const pos = Object.fromEntries(Object.entries(COLUMNAS).map(([k, n]) => [k, limpios.findIndex((t) => n.includes(t))]));
  const faltan = ['numero', 'contratista', 'valorInicial'].filter((k) => pos[k] < 0);
  if (faltan.length) {
    const nombres: Record<string, string> = { numero: 'Número', contratista: 'Contratista', valorInicial: 'Valor inicial' };
    return { contratos: [], errores: [`Faltan columnas: ${faltan.map((f) => nombres[f]).join(', ')}`] };
  }
  const contratos = new Map<string, DatosContrato>();
  const errores: string[] = [];
  filas.forEach((f, i) => {
    const v = (k: string) => (pos[k] >= 0 ? (f[pos[k]] ?? '').trim() : '');
    const linea = `Fila ${i + 2}`;
    if (!v('numero')) { errores.push(`${linea}: falta el número del contrato`); return; }
    const c: any = {};
    for (const [k, max] of Object.entries(LARGOS)) c[k] = v(k).slice(0, max);
    for (const k of ['valorInicial', 'adiciones', 'pagado', 'avance']) {
      c[k] = leerNumero(v(k));
      if (!Number.isFinite(c[k]) || c[k] < 0) { errores.push(`${linea}: "${v(k)}" no es un valor válido`); return; }
    }
    if (!v('contratista')) { errores.push(`${linea}: falta el contratista`); return; }
    if (c.avance > 100) { errores.push(`${linea}: el avance no puede ser mayor que 100`); return; }
    const fecha = leerFecha(v('fecha'));
    if (fecha === null) { errores.push(`${linea}: "${v('fecha')}" no es una fecha válida`); return; }
    c.fecha = fecha;
    if (contratos.has(c.numero)) errores.push(`${linea}: el contrato ${c.numero} está repetido; se usó la última fila`);
    contratos.set(c.numero, c);
  });
  return { contratos: [...contratos.values()], errores };
}
