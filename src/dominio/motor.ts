import type { Accion, Hallazgo, Riesgo, Sujeto } from '../entities';
import type { Valores } from './parametros';

export type Nivel = 'Bajo' | 'Medio' | 'Alto';
const red = (n: number, d = 2) => Math.round((n + Number.EPSILON) * 10 ** d) / 10 ** d;
const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const promedio = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);

// ---------- Matriz de riesgo fiscal (PT 01-PF) ----------
export type SujetoRiesgo = Pick<Sujeto, 'recursos' | 'hallazgos' | 'controlMicro'>;

/** Cada componente se califica de 1 a 5; el resultado va de 20 a 100. */
export function riesgoFiscal(s: SujetoRiesgo, p: Valores): { puntaje: number; nivel: Nivel } | null {
  if (!s.recursos || !s.hallazgos || !s.controlMicro) return null;
  const puntaje = red(
    (s.recursos * p.pesoRecursos + s.hallazgos * p.pesoHallazgos + s.controlMicro * p.pesoControlMicro) / 5, 1,
  );
  return { puntaje, nivel: puntaje >= p.riesgoAlto ? 'Alto' : puntaje >= p.riesgoMedio ? 'Medio' : 'Bajo' };
}

// ---------- Riesgos y controles (PT 04-AFGR, hoja 1) ----------
const CRITERIOS_CONTROL = {
  apropiado: 'pesoApropiado', tipoControl: 'pesoTipoControl', frecuencia: 'pesoFrecuencia',
  segregacion: 'pesoSegregacion', documentacion: 'pesoDocumentacion', clase: 'pesoClase',
} as const;

export type RiesgoCalificable = Pick<Riesgo, 'probabilidad' | 'impacto' | 'control' | 'eficiencia' | keyof typeof CRITERIOS_CONTROL>;

/** Escala de la guía: 1 es adecuado, 3 es inadecuado. Un riesgo sin control vale 3. */
export function disenoControl(r: RiesgoCalificable, p: Valores): number | null {
  if (!r.control?.trim()) return 3;
  let total = 0;
  for (const [campo, peso] of Object.entries(CRITERIOS_CONTROL)) {
    const v = r[campo as keyof typeof CRITERIOS_CONTROL];
    if (!v) return null;
    total += (v * p[peso]) / 100;
  }
  return red(total);
}

export function calificarRiesgo(r: RiesgoCalificable, p: Valores, tipoAuditoria = 'AFGR') {
  const producto = r.probabilidad * r.impacto;
  const inherente: Nivel = producto >= 6 ? 'Alto' : producto >= 3 ? 'Medio' : 'Bajo';
  const valorInherente = { Bajo: 1, Medio: 2, Alto: 3 }[inherente];
  const diseno = disenoControl(r, p);
  const combinadoValor = diseno === null ? null : red(valorInherente * diseno);
  const combinado: Nivel | null =
    combinadoValor === null ? null : combinadoValor > 4 ? 'Alto' : combinadoValor > 2 ? 'Medio' : 'Bajo';
  // Sin control no hay nada que probar: la eficiencia también es la más baja.
  const eficiencia = r.control?.trim() ? r.eficiencia || null : 3;
  const peso = (tipoAuditoria === 'AC' ? p.cfiDisenoAC : p.cfiDiseno) / 100;
  const cfi = diseno === null || eficiencia === null ? null : red(diseno * peso + eficiencia * (1 - peso));
  const disenoNivel = diseno === null ? null
    : diseno <= p.cfiEficiente ? 'Adecuado' : diseno < p.cfiIneficiente ? 'Parcialmente adecuado' : 'Inadecuado';
  return { inherente, valorInherente, diseno, disenoNivel, combinado, combinadoValor, cfi };
}

export function conceptoCfi(puntaje: number, p: Valores) {
  return puntaje <= p.cfiEficiente ? 'Eficiente' : puntaje < p.cfiIneficiente ? 'Con deficiencias' : 'Ineficiente';
}

export function controlFiscalInterno(riesgos: RiesgoCalificable[], p: Valores, tipo = 'AFGR') {
  const calificados = riesgos.map((r) => calificarRiesgo(r, p, tipo));
  const completos = calificados.filter((c) => c.cfi !== null);
  const puntaje = completos.length === riesgos.length ? promedio(completos.map((c) => c.cfi!)) : null;
  const valor = puntaje === null ? null : red(puntaje);
  return {
    puntaje: valor,
    concepto: valor === null ? null : conceptoCfi(valor, p),
    evaluados: completos.length,
    total: riesgos.length,
  };
}

// ---------- Materialidad (num. 7.2.1.8) ----------
export interface Antecedentes {
  opinionAnterior?: number;
  cfiAnterior?: number;
  fenecimientoAnterior?: number;
}

/** Puntaje de 1 (favorable) a 3 (desfavorable). A mayor puntaje, menor porcentaje de materialidad. */
export function materialidad(
  base: number, a: Antecedentes, riesgos: RiesgoCalificable[], p: Valores,
  ambito: 'Fin' | 'Pre', ajuste?: number,
) {
  const calif = riesgos.map((r) => calificarRiesgo(r, p));
  const disenos = calif.map((c) => c.diseno).filter((v): v is number => v !== null);
  const combinados = calif.map((c) => c.combinado).filter((v): v is Nivel => v !== null)
    .map((n) => ({ Bajo: 1, Medio: 2, Alto: 3 })[n]);
  const factores = {
    opinionAnterior: num(a.opinionAnterior), cfiAnterior: num(a.cfiAnterior),
    fenecimientoAnterior: num(a.fenecimientoAnterior),
    disenoControl: promedio(disenos) ?? 0, riesgoCombinado: promedio(combinados) ?? 0,
  };
  const faltan = Object.entries(factores).filter(([, v]) => !v).map(([k]) => k);
  const max = p[`mpMax${ambito}`];
  const min = p[`mpMin${ambito}`];
  const puntaje = faltan.length ? null : red(promedio(Object.values(factores))!);
  const sugerido = puntaje === null ? null : red(max - ((puntaje - 1) / 2) * (max - min));
  const porcentaje = num(ajuste) > 0 ? num(ajuste) : sugerido;
  const riesgo: Nivel = factores.riesgoCombinado > 2.33 ? 'Alto' : factores.riesgoCombinado > 1.66 ? 'Medio' : 'Bajo';
  const lista = porcentaje !== null && base > 0;
  const mp = lista ? Math.round((base * porcentaje!) / 100) : null;
  return {
    base, puntaje, sugerido, porcentaje, faltan, riesgo,
    planeacion: mp,
    ejecucion: mp === null || !factores.riesgoCombinado ? null : Math.round((mp * p[`me${riesgo}`]) / 100),
  };
}

// ---------- Opinión y conceptos (num. 7.2.3.1) ----------
export type HallazgoEfecto = Pick<Hallazgo, 'afecta' | 'efectoTipo' | 'efectoValor' | 'cualitativo' | 'estado'>;
export type Opinion = 'Sin salvedades' | 'Con salvedades' | 'Negativa' | 'Abstención';
export type Concepto = 'Razonable' | 'Con salvedades' | 'No razonable' | 'Abstención';

export function acumular(hallazgos: HallazgoEfecto[], afecta: string) {
  const propios = hallazgos.filter((h) => h.estado !== 'desvirtuado' && h.afecta === afecta);
  // Un efecto sin tipo se trata como incorrección: nunca debe quedar por fuera de la opinión.
  const suma = (t: string) => propios.filter((h) => (h.efectoTipo || 'incorreccion') === t).reduce((s, h) => s + num(h.efectoValor), 0);
  return {
    incorrecciones: suma('incorreccion'),
    imposibilidades: suma('imposibilidad'),
    cualitativas: propios.filter((h) => h.cualitativo).length,
  };
}

/** Tabla 5 de la guía, más la regla de las incorrecciones cualitativas (num. 7.2.2.3.2). */
export function opinion(mp: number, e: ReturnType<typeof acumular>, p: Valores): { opinion: Opinion; veces: number } {
  const total = e.incorrecciones + e.imposibilidades;
  const veces = red(total / mp);
  const generalizada = total > mp * p.vecesGeneralizada;
  if (generalizada) return { opinion: e.imposibilidades > e.incorrecciones ? 'Abstención' : 'Negativa', veces };
  if (p.cualitativasGeneralizada > 0 && e.cualitativas >= p.cualitativasGeneralizada) return { opinion: 'Negativa', veces };
  if (total >= mp || e.cualitativas > 0) return { opinion: 'Con salvedades', veces };
  return { opinion: 'Sin salvedades', veces };
}

/** Tabla 7: la misma escala, con los nombres del concepto presupuestal. */
export const aConcepto = (o: Opinion): Concepto =>
  o === 'Sin salvedades' ? 'Razonable' : o === 'Negativa' ? 'No razonable' : o;

export type Gestion = 'Favorable' | 'Con observaciones' | 'Desfavorable';
export function conceptoGestion(planeacion: number, contractual: number, p: Valores): { puntaje: number; concepto: Gestion } {
  const puntaje = red((planeacion * p.pesoPlaneacion + contractual * p.pesoContractual) / 100, 1);
  return {
    puntaje,
    concepto: puntaje >= p.gestionFavorable ? 'Favorable'
      : puntaje >= p.gestionObservaciones ? 'Con observaciones' : 'Desfavorable',
  };
}

/** Tabla 9. */
export function consolidar(presupuestal: Concepto, gestion: Gestion): Concepto {
  if (presupuestal === 'No razonable' || presupuestal === 'Abstención') return presupuestal;
  return gestion === 'Desfavorable' ? 'No razonable' : presupuestal;
}

/** Tabla 10. */
export function fenece(financiera: Opinion, consolidado: Concepto): boolean {
  return (financiera === 'Sin salvedades' || financiera === 'Con salvedades') &&
    (consolidado === 'Razonable' || consolidado === 'Con salvedades');
}

export function evaluarAFGR(datos: any, riesgos: Riesgo[], hallazgos: HallazgoEfecto[], p: Valores) {
  const d = datos?.afgr ?? {};
  const de = (m: string) => riesgos.filter((r) => r.macroproceso === m);
  const mpFin = materialidad(num(d.baseFinanciera), d, de('financiero'), p, 'Fin', d.pctFinanciero);
  const mpPre = materialidad(num(d.basePresupuestal), d, de('presupuestal'), p, 'Pre', d.pctPresupuestal);
  const efFin = acumular(hallazgos, 'financiero');
  const efPre = acumular(hallazgos, 'presupuestal');
  const opFin = mpFin.planeacion ? opinion(mpFin.planeacion, efFin, p) : null;
  const opPre = mpPre.planeacion ? opinion(mpPre.planeacion, efPre, p) : null;
  const tiene = (v: unknown) => v !== undefined && v !== null && v !== '';
  const gestion = tiene(d.planeacion) && tiene(d.contractual)
    ? conceptoGestion(num(d.planeacion), num(d.contractual), p) : null;
  const presupuestal = opPre ? aConcepto(opPre.opinion) : null;
  const consolidado = presupuestal && gestion ? consolidar(presupuestal, gestion.concepto) : null;
  const pendientes: string[] = [];
  if (!mpFin.planeacion) pendientes.push('Completar la materialidad de los estados financieros');
  if (!mpPre.planeacion) pendientes.push('Completar la materialidad del presupuesto');
  if (!gestion) pendientes.push('Calificar planeación y resultados, y gestión contractual');
  return {
    materialidadFinanciera: mpFin, materialidadPresupuestal: mpPre,
    efectosFinancieros: efFin, efectosPresupuestales: efPre,
    opinionFinanciera: opFin, conceptoPresupuestal: presupuestal, vecesPresupuestal: opPre?.veces ?? null,
    gestion, consolidado,
    fenecimiento: opFin && consolidado ? (fenece(opFin.opinion, consolidado) ? 'Fenece' : 'No fenece') : null,
    preliminar: hallazgos.some((h) => h.estado === 'observacion'),
    pendientes,
  };
}

// ---------- Auditoría de desempeño (PT 01-AD y PT 02-AD) ----------
export const CRITERIOS_AD = ['importancia', 'rendicion', 'impacto', 'auditabilidad', 'apoyo', 'riesgos'];
export function evaluarAD(datos: any) {
  const d = datos?.ad ?? {};
  const notas = CRITERIOS_AD.map((c) => num(d.criterios?.[c])).filter((n) => n >= 1 && n <= 5);
  const preguntas = (Array.isArray(d.preguntas) ? d.preguntas : []).map((q: any) => {
    const cumple = ['claro', 'relevante', 'economico', 'medible', 'adecuado'].filter((c) => q?.crema?.[c]).length;
    return { crema: cumple, completa: Boolean(q?.pregunta && q?.criterio && q?.metodo) };
  });
  const puntaje = notas.length === CRITERIOS_AD.length ? red((promedio(notas)! / 5) * 100, 1) : null;
  return { prioridad: puntaje, calificados: notas.length, preguntas };
}

// ---------- Auditoría de cumplimiento (capítulo 9) ----------
export function evaluarAC(datos: any, hallazgos: HallazgoEfecto[], p: Valores) {
  const d = datos?.ac ?? {};
  const base = num(d.base);
  const porcentaje = num(d.porcentaje) > 0 ? num(d.porcentaje) : p.mpCumplimiento;
  const material = base > 0 ? Math.round((base * porcentaje) / 100) : null;
  const vigentes = hallazgos.filter((h) => h.estado !== 'desvirtuado');
  const cuantitativos = material === null ? 0 : vigentes.filter((h) => num(h.efectoValor) >= material).length;
  const cualitativos = vigentes.filter((h) => h.cualitativo).length;
  const suma = vigentes.reduce((s, h) => s + num(h.efectoValor), 0);
  const hayMaterial = cuantitativos + cualitativos > 0 || (material !== null && suma >= material);
  let concepto: string | null = null;
  if (material !== null) {
    if (d.limitacion === 'generalizada') concepto = 'Abstención de concepto';
    else if (hayMaterial) concepto = d.generalizado ? 'Incumplimiento material adverso' : 'Incumplimiento material con reserva';
    else if (d.limitacion === 'material') concepto = 'Con reservas';
    else concepto = 'Sin reservas';
  }
  return { base, porcentaje, material, suma, cuantitativos, cualitativos, concepto };
}

// ---------- Plan de mejoramiento (PT 06-PF) ----------
const PUNTOS: Record<string, number> = { total: 100, parcial: 50, no: 0 };
export type AccionEvaluable = Pick<Accion, 'fin' | 'cumplimiento' | 'efectividad'>;

export function estadoAccion(a: AccionEvaluable, hoy: string) {
  if (a.cumplimiento === 'total') return 'Cumplida';
  if (a.fin && a.fin < hoy) return 'Vencida';
  return 'En curso';
}

/** Solo se evalúan las acciones cuya fecha ya terminó (num. 5.3.3.5). */
export function evaluarPlan(acciones: AccionEvaluable[], p: Valores, hoy: string) {
  const vencidas = acciones.filter((a) => a.fin && a.fin < hoy);
  const listas = vencidas.filter((a) => a.cumplimiento in PUNTOS && a.efectividad in PUNTOS);
  const cumplimiento = promedio(listas.map((a) => PUNTOS[a.cumplimiento]));
  const efectividad = promedio(listas.map((a) => PUNTOS[a.efectividad]));
  const puntaje = cumplimiento === null || listas.length < vencidas.length ? null
    : red((cumplimiento * p.pesoCumplimiento + efectividad! * p.pesoEfectividad) / 100, 1);
  return {
    total: acciones.length, evaluables: vencidas.length, evaluadas: listas.length,
    cumplimiento: cumplimiento === null ? null : red(cumplimiento, 1),
    efectividad: efectividad === null ? null : red(efectividad, 1),
    puntaje, concepto: puntaje === null ? null : puntaje >= p.planCumple ? 'Cumple' : 'No cumple',
  };
}

// ---------- Muestreo (PT 08-PF, num. 5.4.1.5) ----------
/** Valores Z de la guía: 1,64 para 90% y 2,58 para 99%. */
export const Z: Record<string, number> = { '90': 1.64, '95': 1.96, '99': 2.58 };
export function muestra(N: number, exito: number, confianza: string, error: number): number {
  const P = exito / 100;
  const E = error / 100;
  const z = Z[confianza];
  const pq = z * z * P * (1 - P);
  return Math.min(N, Math.ceil((N * pq) / ((N - 1) * E * E + pq)));
}
