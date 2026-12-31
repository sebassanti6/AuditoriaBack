/**
 * Puntos de riesgo fiscal del "Catálogo indicativo y enunciativo de puntos de riesgo fiscal
 * y circunstancias inmediatas" de Función Pública (2022), resumidos.
 * Es orientador, no obligatorio. La GAT 4.0 lo usa en la prueba de recorrido (PT 04-AFGR, hoja 1).
 * El catálogo se presenta como de 50 puntos, pero su tabla numera 51.
 */
export const RIESGOS_FISCALES: { id: number; grupo: string; texto: string }[] = ([
  ['Obligaciones y pagos', [
    [1, 'Pago de multas o sanciones'], [2, 'Pago de intereses de mora'], [3, 'Viáticos u honorarios de viaje sin justificación o por encima de lo permitido'],
    [4, 'Mayor valor pagado en impuestos'], [5, 'Saldos a favor sin cobrar'], [51, 'Vencimiento de plazos para cobrar deudas a favor'],
  ]],
  ['Bienes', [
    [6, 'Pérdida, hurto o faltante de bienes'], [7, 'Error en avalúos de inmuebles'], [8, 'Daño en bienes muebles'],
    [42, 'Deterioro de bienes u obras por falta de mantenimiento'], [45, 'Compra de predios sin las especificaciones requeridas'], [46, 'Pérdida de la tenencia de inmuebles'],
  ]],
  ['Defensa judicial', [
    [9, 'Honorarios de apoderado con vencimiento de términos u otra omisión'], [10, 'Intereses por pago tardío de sentencias y conciliaciones'],
    [11, 'Caducidad o fallas en la acción de repetición'], [12, 'Omisión en el cobro judicial de cláusula penal o perjuicios'],
  ]],
  ['Planeación del contrato', [
    [13, 'Bienes o servicios ajenos a las funciones de la entidad'], [14, 'Compra de bienes innecesarios o suntuosos'], [15, 'Estudios y diseños pagados sin la calidad exigida'],
    [16, 'Estudios y diseños con amparo de calidad vencido'], [17, 'Sobrecostos en los precios'], [18, 'Riesgos previsibles que no se asignaron al contratista'],
    [19, 'Bienes de la entidad sin incluir en los seguros'], [20, 'Contrato sin garantía de cumplimiento'], [21, 'Garantía por debajo de lo que exige la ley'],
  ]],
  ['Ejecución del contrato', [
    [22, 'Pago de bienes, servicios u obras sin la calidad exigida'], [23, 'Recibo a satisfacción de bienes u obras inconclusos o sin utilidad'],
    [24, 'Modificaciones por culpa del contratista que paga la entidad'], [25, 'Mal manejo o falta de amortización del anticipo'], [26, 'Rendimientos del anticipo sin devolver'],
    [27, 'Desequilibrio contractual causado por la entidad'], [28, 'Errores en actas de recibo'], [29, 'Adición de ítems nuevos sin estudio de mercado o con sobrecosto'],
    [30, 'Mayores cantidades pagadas por encima del precio pactado'], [31, 'Multa o cláusula penal mal calculada'],
  ]],
  ['Recibo y liquidación', [
    [32, 'Colapso o fallas en la estabilidad de la obra'], [33, 'Pago total con un alcance menor al contratado'], [34, 'Obra o producto que no funciona'],
    [35, 'Bienes, servicios u obras inconclusos después de terminar el contrato'], [36, 'Impuestos o contribuciones mal descontados al contratista'], [37, 'Comisión de éxito sin justificación'],
    [38, 'Liquidación con imprecisiones de fondo'], [39, 'Liquidación sin las sanciones impuestas'], [40, 'Pérdida de competencia para liquidar con saldos a favor'],
    [41, 'Liquidación de mutuo acuerdo con imprecisiones o falsedades'], [43, 'Acta de recibo final con imprecisiones de fondo'], [44, 'Reintegro de saldos sin indexar'],
  ]],
  ['Subsidios', [
    [47, 'Bases de datos con fallas que causan pagos sin requisitos'], [48, 'Subsidios a personas fallecidas'], [49, 'Subsidios a personas sin derecho'], [50, 'Subsidios por encima de lo otorgado'],
  ]],
] as [string, [number, string][]][]).flatMap(([grupo, l]) => l.map(([id, texto]) => ({ id, grupo, texto })));

export const riesgoFiscalDe = (id: number) => RIESGOS_FISCALES.find((x) => x.id === id)?.texto ?? '';
