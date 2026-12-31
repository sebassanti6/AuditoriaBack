import type { Auditoria, Beneficio, Hallazgo, Organizacion, Riesgo, Sujeto } from '../entities';
import { evaluarAC, evaluarAFGR, controlFiscalInterno } from './motor';
import type { Alerta, DatosContrato } from './contratos';
import type { Valores } from './parametros';

export interface Seccion { titulo: string; nivel?: 2 | 3; parrafos?: string[]; tabla?: { columnas: string[]; filas: string[][] }; }
export interface Informe { titulo: string; modelo: string; encabezado: [string, string][]; secciones: Seccion[]; avisos: string[]; nota: string; }

export const TIPOS_INFORME = ['preliminar', 'carta', 'final', 'traslado'] as const;
export type TipoInforme = (typeof TIPOS_INFORME)[number];

export const NOMBRE_TIPO: Record<string, string> = {
  AFGR: 'Auditoría financiera, de gestión y resultados',
  AD: 'Auditoría de desempeño',
  AC: 'Auditoría de cumplimiento',
  AEF: 'Actuación especial de fiscalización',
};
const MODELOS: Record<string, Partial<Record<TipoInforme, string>>> = {
  AFGR: { preliminar: 'Modelo 10-AFGR', final: 'Modelo 11-AFGR' },
  AD: { final: 'Modelo 08-AD' },
  AEF: { final: 'Modelo 04-AEF' },
};

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
export const incidencias = (h: Hallazgo) => ['Administrativa', h.fiscal && 'fiscal', h.disciplinario && 'disciplinaria', h.penal && 'penal', h.sancionatorio && 'sancionatoria'].filter(Boolean).join(', ');

interface Entrada {
  tipo: TipoInforme; org: Organizacion; auditoria: Auditoria; sujeto: Sujeto;
  hallazgos: Hallazgo[]; riesgos: Riesgo[]; beneficios: Beneficio[]; parametros: Valores;
}

export function generarInforme(e: Entrada): Informe {
  const { tipo, auditoria: a, sujeto, org, parametros: p } = e;
  const avisos: string[] = [];
  const o = (v: string | null | undefined, falta: string) => {
    if (v?.trim()) return v.trim();
    avisos.push(`Falta ${falta}`);
    return `[Pendiente: ${falta}]`;
  };

  const abiertas = e.hallazgos.filter((h) => h.estado === 'observacion').length;
  // Un informe final solo lleva lo que quedó en firme después de la contradicción.
  const enFirme = tipo === 'final' || tipo === 'traslado';
  const lista = e.hallazgos.filter((h) => (enFirme ? h.estado === 'hallazgo' : h.estado !== 'desvirtuado') && (tipo !== 'traslado' || h.fiscal));
  if (enFirme && abiertas) avisos.push(abiertas === 1 ? 'Hay 1 observación sin decidir. No aparece en este documento' : `Hay ${abiertas} observaciones sin decidir. No aparecen en este documento`);
  if (!lista.length) avisos.push(tipo === 'traslado' ? 'No hay hallazgos fiscales en firme para trasladar' : 'No hay observaciones o hallazgos para incluir');

  const nombre = enFirme ? 'Hallazgo' : 'Observación';
  const titulos: Record<TipoInforme, string> = {
    preliminar: 'Informe preliminar', carta: 'Carta de observaciones', final: 'Informe final', traslado: 'Traslado de hallazgos fiscales',
  };
  const secciones: Seccion[] = [];

  if (tipo === 'preliminar' || tipo === 'final') {
    secciones.push({ titulo: 'Objetivo', parrafos: [o(a.objetivo, 'el objetivo de la auditoría')] });
    secciones.push({ titulo: 'Alcance', parrafos: [o(a.alcance, 'el alcance de la auditoría')] });
    secciones.push(...resultados());
  }
  if (tipo === 'carta' || tipo === 'preliminar') {
    secciones.push({
      titulo: 'Derecho de contradicción',
      parrafos: [`El sujeto de control cuenta con ${p.diasRespuesta} días hábiles, contados desde el recibo de esta comunicación, para responder y aportar los soportes que considere pertinentes.`],
    });
  }

  lista.forEach((h, i) => {
    const ref = `${nombre} ${i + 1}`;
    const partes: Seccion[] = [
      { titulo: `${ref}. ${h.titulo}`, parrafos: [`Incidencia: ${incidencias(h)}.${h.cuantia ? ` Cuantía: ${pesos(h.cuantia)}.` : ''}`] },
      { titulo: 'Condición', nivel: 3, parrafos: [o(h.condicion, `la condición de "${h.titulo}"`)] },
      { titulo: 'Criterio', nivel: 3, parrafos: [o(h.criterio, `el criterio de "${h.titulo}"`)] },
      { titulo: 'Causa', nivel: 3, parrafos: [o(h.causa, `la causa de "${h.titulo}"`)] },
      { titulo: 'Efecto', nivel: 3, parrafos: [o(h.efecto, `el efecto de "${h.titulo}"`)] },
    ];
    if (tipo === 'final' || tipo === 'traslado') {
      partes.push({ titulo: 'Respuesta del sujeto de control', nivel: 3, parrafos: [h.respuesta?.trim() || 'No se recibió respuesta.'] });
      partes.push({ titulo: 'Análisis de la respuesta', nivel: 3, parrafos: [o(h.analisis, `el análisis de la respuesta en "${h.titulo}"`)] });
    }
    if (tipo === 'traslado') {
      partes.push({ titulo: 'Presuntos responsables', nivel: 3, parrafos: [o(h.responsables, `los presuntos responsables de "${h.titulo}"`)] });
      if (!h.cuantia) avisos.push(`Falta la cuantía del daño en "${h.titulo}"`);
    }
    secciones.push(...partes);
  });

  if (lista.length) {
    const total = lista.filter((h) => h.fiscal).reduce((s, h) => s + h.cuantia, 0);
    secciones.push({
      titulo: `Tabla de ${enFirme ? 'hallazgos' : 'observaciones'}`,
      tabla: { columnas: ['N.º', 'Título', 'Incidencia', 'Cuantía'], filas: lista.map((h, i) => [String(i + 1), h.titulo, incidencias(h), h.cuantia ? pesos(h.cuantia) : '-']) },
      parrafos: total ? [`Cuantía total con incidencia fiscal: ${pesos(total)}.`] : [],
    });
  }
  if (tipo === 'final') {
    if (e.beneficios.length) {
      secciones.push({
        titulo: 'Beneficios del control fiscal',
        tabla: { columnas: ['Tipo', 'Descripción', 'Valor'], filas: e.beneficios.map((b) => [NOMBRE_BENEFICIO[b.tipo] ?? b.tipo, b.descripcion ?? '', b.tipo === 'cualificable' ? '-' : pesos(b.valor)]) },
      });
    }
    secciones.push({ titulo: 'Plan de mejoramiento', parrafos: ['El sujeto de control debe elaborar y presentar un plan de mejoramiento que atienda las causas de los hallazgos, en los términos que fije la contraloría.'] });
  }

  function resultados(): Seccion[] {
    const r: Seccion[] = [];
    if (a.tipo === 'AFGR') {
      const v = evaluarAFGR(a.datos, e.riesgos, e.hallazgos, p);
      const s = (x: string | null | undefined) => x ?? 'Pendiente';
      avisos.push(...v.pendientes);
      r.push({
        titulo: 'Opinión, conceptos y fenecimiento',
        tabla: {
          columnas: ['Aspecto', 'Resultado'],
          filas: [
            ['Opinión sobre los estados financieros', s(v.opinionFinanciera?.opinion)],
            ['Concepto sobre la gestión presupuestal', s(v.conceptoPresupuestal)],
            ['Concepto sobre la gestión y resultados', v.gestion ? `${v.gestion.concepto} (${v.gestion.puntaje.toLocaleString('es-CO')}%)` : 'Pendiente'],
            ['Concepto consolidado', s(v.consolidado)],
            ['Cuenta de la vigencia', s(v.fenecimiento)],
          ],
        },
      });
    }
    if (a.tipo === 'AC') {
      const v = evaluarAC(a.datos, e.hallazgos, p);
      if (!v.concepto) avisos.push('Falta la base de materialidad para emitir el concepto');
      r.push({ titulo: 'Concepto de cumplimiento', parrafos: [v.concepto ?? '[Pendiente: concepto]'] });
    }
    if (a.tipo === 'AD') {
      const ps = (a.datos?.ad?.preguntas ?? []) as any[];
      if (!ps.length) avisos.push('Falta registrar las preguntas de auditoría');
      else r.push({ titulo: 'Preguntas y conclusiones', tabla: { columnas: ['Pregunta', 'Criterio', 'Conclusión'], filas: ps.map((q) => [String(q?.pregunta ?? ''), String(q?.criterio ?? ''), String(q?.conclusion || 'Pendiente')]) } });
    }
    if (a.tipo === 'AEF') r.push({ titulo: 'Hechos relevantes', parrafos: [o(a.datos?.aef?.hechos, 'la descripción de los hechos')] });
    const cfi = controlFiscalInterno(e.riesgos, p, a.tipo);
    if (cfi.concepto) r.push({ titulo: 'Control fiscal interno', parrafos: [`Calificación: ${cfi.puntaje!.toLocaleString('es-CO')}. Concepto: ${cfi.concepto}.`] });
    else avisos.push('La calificación del control fiscal interno está incompleta');
    return r;
  }

  return {
    titulo: titulos[tipo],
    modelo: tipo === 'traslado' ? 'Modelo 14-PF' : (MODELOS[a.tipo]?.[tipo] ?? ''),
    encabezado: [
      ['Entidad', org.nombre], ['Sujeto de control', sujeto.nombre], ['NIT', sujeto.nit || '-'],
      ['Actuación', `${NOMBRE_TIPO[a.tipo]} ${a.codigo}`], ['Vigencia', String(a.vigencia)], ['Equipo', a.equipo || '-'],
    ],
    secciones, avisos: [...new Set(avisos)],
    nota: 'Borrador generado con una herramienta de apoyo. El pronunciamiento corresponde a la contraloría competente (Constitución Política, arts. 267, 268 y 272; Decreto Ley 403 de 2020).',
  };
}

/** Informe de analítica de contratación: resume lo cargado y las señales, sin concluir. */
export function informeAnalitica(e: { org: Organizacion; sujeto: Sujeto; contratos: DatosContrato[]; alertas: Alerta[]; modalidades: { nombre: string; n: number; valor: number }[]; total: number; fecha: string; lectura?: string }): Informe {
  const { contratos: cs, alertas } = e;
  const fechas = cs.map((c) => c.fecha).filter(Boolean).sort();
  const sin = (n: number, que: string) => (n ? [`${n === 1 ? 'Hay 1 contrato' : `Hay ${n} contratos`} sin ${que}`] : []);
  const avisos = cs.length
    ? [...sin(cs.filter((c) => !c.fecha).length, 'fecha: no se revisa si hubo fraccionamiento'), ...sin(cs.filter((c) => !c.modalidad).length, 'modalidad'), ...sin(cs.filter((c) => !c.nitContratista).length, 'NIT: se agrupan por nombre')]
    : ['No hay contratos cargados para analizar'];
  const senalados = new Set(alertas.flatMap((a) => a.contratos)).size;
  return {
    titulo: 'Informe de analítica de contratación', modelo: '',
    encabezado: [['Elaborado por', e.org.nombre], ['Entidad analizada', e.sujeto.nombre], ['NIT', e.sujeto.nit || '-'], ['Contratos', fechas.length ? `${cs.length}, firmados entre ${fechas[0]} y ${fechas[fechas.length - 1]}` : String(cs.length)], ['Fecha del informe', e.fecha]],
    secciones: [
      { titulo: 'Resumen', parrafos: [`Se analizaron ${cs.length} contratos por ${pesos(e.total)}. Las reglas encontraron ${alertas.length} señales en ${senalados} contratos; ${alertas.filter((a) => a.gravedad === 'Alta').length} son de gravedad alta.`] },
      ...(e.lectura ? [{ titulo: 'Lectura de los resultados', parrafos: [...e.lectura.split(/\n+/).filter(Boolean), 'Texto redactado con inteligencia artificial. Debe revisarse antes de usarlo.'] }] : []),
      { titulo: 'Valor por modalidad', tabla: { columnas: ['Modalidad', 'Contratos', 'Valor'], filas: e.modalidades.map((m) => [m.nombre, String(m.n), pesos(m.valor)]) } },
      alertas.length
        ? { titulo: 'Señales encontradas', tabla: { columnas: ['Señal', 'Gravedad', 'Contratos', 'Detalle', 'Riesgo fiscal por revisar'], filas: alertas.map((a) => [a.regla, a.gravedad, a.contratos.join(', '), a.detalle, `${a.riesgo} (n.º ${a.punto})`]) } }
        : { titulo: 'Señales encontradas', parrafos: ['Las reglas no encontraron señales en los contratos cargados.'] },
      { titulo: 'Alcance y límites', parrafos: ['El análisis usa solo los datos cargados y no verifica su exactitud. Una señal indica qué conviene revisar; no prueba una irregularidad ni un daño al patrimonio público.', 'Los riesgos fiscales citan el catálogo indicativo de Función Pública, que es orientador. La relación entre cada señal y un punto del catálogo es un criterio de esta herramienta.'] },
    ],
    avisos,
    nota: 'Informe de apoyo hecho con analítica de datos. No constituye un pronunciamiento de control fiscal.',
  };
}

export const NOMBRE_BENEFICIO: Record<string, string> = { ahorro: 'Ahorro', recuperacion: 'Recuperación', compensacion: 'Compensación o mitigación', cualificable: 'Cualificable' };
