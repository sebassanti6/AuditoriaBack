/**
 * Reglas de cálculo que cada organización puede ajustar.
 * `fuente` dice de dónde sale el valor inicial:
 *  - 'GAT 4.0': aparece en el texto de la guía (se cita el numeral).
 *  - 'Plan': viene del plan de negocio, que lo toma de los papeles de trabajo.
 *  - 'Por confirmar': la guía remite a un anexo o papel de trabajo que no tuvimos a la vista.
 */
export interface Parametro {
  clave: string;
  grupo: string;
  etiqueta: string;
  valor: number;
  fuente: 'GAT 4.0' | 'Ley' | 'Plan' | 'Por confirmar';
  nota?: string;
  max?: number;
  /** Los parámetros con la misma marca deben sumar 100. */
  suma?: string;
}

const p = (
  grupo: string, clave: string, etiqueta: string, valor: number,
  fuente: Parametro['fuente'], extra: Partial<Parametro> = {},
): Parametro => ({ grupo, clave, etiqueta, valor, fuente, ...extra });

export const PARAMETROS: Parametro[] = [
  p('Matriz de riesgo fiscal', 'pesoRecursos', 'Peso de recursos (%)', 50, 'Plan', { suma: 'riesgo', max: 100 }),
  p('Matriz de riesgo fiscal', 'pesoHallazgos', 'Peso de hallazgos (%)', 25, 'Plan', { suma: 'riesgo', max: 100 }),
  p('Matriz de riesgo fiscal', 'pesoControlMicro', 'Peso de control micro (%)', 25, 'Plan', { suma: 'riesgo', max: 100 }),
  p('Matriz de riesgo fiscal', 'riesgoAlto', 'Riesgo alto desde (puntos)', 70, 'Por confirmar', { max: 100, nota: 'PT 01-PF' }),
  p('Matriz de riesgo fiscal', 'riesgoMedio', 'Riesgo medio desde (puntos)', 45, 'Por confirmar', { max: 100, nota: 'PT 01-PF' }),

  p('Diseño de controles', 'pesoApropiado', 'Control apropiado (%)', 30, 'GAT 4.0', { suma: 'control', max: 100, nota: 'Num. 7.2.1.6' }),
  p('Diseño de controles', 'pesoTipoControl', 'Tipo de control (%)', 25, 'GAT 4.0', { suma: 'control', max: 100, nota: 'Num. 7.2.1.6' }),
  p('Diseño de controles', 'pesoFrecuencia', 'Frecuencia (%)', 10, 'GAT 4.0', { suma: 'control', max: 100, nota: 'Num. 7.2.1.6' }),
  p('Diseño de controles', 'pesoSegregacion', 'Segregación (%)', 25, 'GAT 4.0', { suma: 'control', max: 100, nota: 'Num. 7.2.1.6' }),
  p('Diseño de controles', 'pesoDocumentacion', 'Documentación (%)', 5, 'GAT 4.0', { suma: 'control', max: 100, nota: 'Num. 7.2.1.6' }),
  p('Diseño de controles', 'pesoClase', 'Clase (%)', 5, 'GAT 4.0', { suma: 'control', max: 100, nota: 'Num. 7.2.1.6' }),

  p('Control fiscal interno', 'cfiDiseno', 'Peso del diseño del control (%)', 25, 'GAT 4.0', { max: 100, nota: 'Num. 7.2.2.4. La eficiencia pesa el resto.' }),
  p('Control fiscal interno', 'cfiDisenoAC', 'Peso del diseño en auditoría de cumplimiento (%)', 20, 'GAT 4.0', { max: 100, nota: 'Capítulo 9' }),
  p('Control fiscal interno', 'cfiEficiente', 'Eficiente hasta', 1.5, 'GAT 4.0', { max: 3, nota: 'Num. 5.4.1.3, tabla 2' }),
  p('Control fiscal interno', 'cfiIneficiente', 'Ineficiente desde', 2, 'GAT 4.0', { max: 3, nota: 'Num. 5.4.1.3, tabla 2' }),

  p('Materialidad', 'mpMaxFin', 'Porcentaje máximo, estados financieros', 1, 'Por confirmar', { max: 20, nota: 'Anexo 05-AFGR. Rango usado en informes publicados: 0,5% a 1%' }),
  p('Materialidad', 'mpMinFin', 'Porcentaje mínimo, estados financieros', 0.5, 'Por confirmar', { max: 20, nota: 'Anexo 05-AFGR. Rango usado en informes publicados: 0,5% a 1%' }),
  p('Materialidad', 'mpMaxPre', 'Porcentaje máximo, presupuesto', 0.5, 'Por confirmar', { max: 20, nota: 'Anexo 05-AFGR. Informes publicados usan 0,25% y 0,5%' }),
  p('Materialidad', 'mpMinPre', 'Porcentaje mínimo, presupuesto', 0.25, 'Por confirmar', { max: 20, nota: 'Anexo 05-AFGR. Informes publicados usan 0,25% y 0,5%' }),
  p('Materialidad', 'mpCumplimiento', 'Porcentaje, auditoría de cumplimiento', 1, 'Por confirmar', { max: 20, nota: 'Anexo 04-AC' }),
  p('Materialidad', 'meBajo', 'Materialidad de ejecución con riesgo bajo (% de la MP)', 80, 'GAT 4.0', { max: 100, nota: 'Num. 7.2.1.8.2: entre 60% y 80%' }),
  p('Materialidad', 'meMedio', 'Materialidad de ejecución con riesgo medio (% de la MP)', 70, 'GAT 4.0', { max: 100, nota: 'Punto medio del rango 60%-80%' }),
  p('Materialidad', 'meAlto', 'Materialidad de ejecución con riesgo alto (% de la MP)', 60, 'GAT 4.0', { max: 100, nota: 'Num. 7.2.1.8.2. A mayor riesgo, más pruebas.' }),

  p('Opinión y conceptos', 'vecesGeneralizada', 'Veces la materialidad para ser generalizada', 5, 'GAT 4.0', { max: 100, nota: 'Num. 7.2.3.1.1, tabla 5' }),
  p('Opinión y conceptos', 'cualitativasGeneralizada', 'Incorrecciones cualitativas para ser generalizada', 3, 'GAT 4.0', { max: 100, nota: 'Num. 7.2.2.3.2' }),
  p('Opinión y conceptos', 'gestionFavorable', 'Gestión favorable desde (%)', 80, 'GAT 4.0', { max: 100, nota: 'Num. 7.2.3.1.2, tabla 8' }),
  p('Opinión y conceptos', 'gestionObservaciones', 'Gestión con observaciones desde (%)', 60, 'GAT 4.0', { max: 100, nota: 'Num. 7.2.3.1.2, tabla 8' }),
  p('Opinión y conceptos', 'pesoPlaneacion', 'Peso de planeación y resultados (%)', 50, 'Por confirmar', { suma: 'gestion', max: 100, nota: 'PT 04-AFGR' }),
  p('Opinión y conceptos', 'pesoContractual', 'Peso de gestión contractual (%)', 50, 'Por confirmar', { suma: 'gestion', max: 100, nota: 'PT 04-AFGR' }),

  p('Plan de mejoramiento', 'pesoCumplimiento', 'Peso del cumplimiento (%)', 20, 'Por confirmar', { suma: 'plan', max: 100, nota: 'PT 06-PF. Varía por contraloría; 20/80 y 80 puntos aparecen en informes publicados' }),
  p('Plan de mejoramiento', 'pesoEfectividad', 'Peso de la efectividad (%)', 80, 'Por confirmar', { suma: 'plan', max: 100, nota: 'PT 06-PF. Varía por contraloría; 20/80 y 80 puntos aparecen en informes publicados' }),
  p('Plan de mejoramiento', 'planCumple', 'El plan cumple desde (puntos)', 80, 'Por confirmar', { max: 100, nota: 'PT 06-PF. Varía por contraloría; 20/80 y 80 puntos aparecen en informes publicados' }),

  p('Plazos (días hábiles)', 'diasRespuesta', 'Respuesta del auditado al informe preliminar', 5, 'GAT 4.0', { max: 60, nota: 'Num. 5.4.1.7, adopción de Sucre. Cada contraloría lo fija.' }),
  p('Plazos (días hábiles)', 'diasProrroga', 'Prórroga de la respuesta', 3, 'GAT 4.0', { max: 60, nota: 'Num. 5.4.1.7, adopción de Sucre' }),
  p('Plazos (días hábiles)', 'diasEntrega', 'Entrega de hallazgos al área competente', 15, 'GAT 4.0', { max: 90, nota: 'Num. 5.3.3.4, adopción de Sucre' }),
  p('Plazos (días hábiles)', 'diasTraslado', 'Traslado de hallazgos a las autoridades', 30, 'GAT 4.0', { max: 90, nota: 'Num. 5.3.3.4, adopción de Sucre' }),

  p('Alertas de contratación', 'topeAdicion', 'Adición máxima sobre el valor inicial (%)', 50, 'Ley', { max: 100, nota: 'Ley 80 de 1993, art. 40, parágrafo' }),
  p('Alertas de contratación', 'diasFraccion', 'Ventana para posible fraccionamiento (días)', 90, 'Por confirmar', { max: 365, nota: 'Criterio de análisis propio' }),
  p('Alertas de contratación', 'topeConcentracion', 'Concentración en un contratista (%)', 30, 'Por confirmar', { max: 100, nota: 'Criterio de análisis propio' }),
  p('Alertas de contratación', 'brechaPago', 'Pago por encima del avance (puntos)', 20, 'Por confirmar', { max: 100, nota: 'Criterio de análisis propio' }),
];

export type Valores = Record<string, number>;

export function valores(propios?: Valores | null): Valores {
  return Object.fromEntries(PARAMETROS.map((x) => [x.clave, propios?.[x.clave] ?? x.valor]));
}

/** Devuelve el problema encontrado, o null si los valores son coherentes. */
export function revisarParametros(v: Valores): string | null {
  for (const x of PARAMETROS) {
    const n = v[x.clave];
    if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > (x.max ?? 100)) {
      return `${x.etiqueta}: escribe un número entre 0 y ${x.max ?? 100}`;
    }
  }
  const sumas: Record<string, number> = {};
  for (const x of PARAMETROS) if (x.suma) sumas[x.suma] = (sumas[x.suma] ?? 0) + v[x.clave];
  for (const [marca, total] of Object.entries(sumas)) {
    if (Math.abs(total - 100) > 0.001) {
      return `Los pesos de "${PARAMETROS.find((x) => x.suma === marca)!.grupo}" deben sumar 100 y suman ${total}`;
    }
  }
  const orden: [string, string][] = [
    ['riesgoMedio', 'riesgoAlto'], ['cfiEficiente', 'cfiIneficiente'], ['mpMinFin', 'mpMaxFin'],
    ['mpMinPre', 'mpMaxPre'], ['gestionObservaciones', 'gestionFavorable'],
  ];
  for (const [a, b] of orden) {
    if (v[a] > v[b]) {
      const e = (c: string) => PARAMETROS.find((x) => x.clave === c)!.etiqueta;
      return `"${e(a)}" no puede ser mayor que "${e(b)}"`;
    }
  }
  return null;
}
