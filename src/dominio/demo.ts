import { DataSource } from 'typeorm';
import { Accion, Actividad, Auditoria, Beneficio, Contrato, Fuente, Hallazgo, Memoria, Papel, Riesgo, Sujeto } from '../entities';
import { hoyColombia } from './calendario';

/** Datos ficticios para conocer la herramienta. Ninguna entidad, persona o cifra es real. */
export async function sembrarDemo(ds: DataSource, orgId: number) {
  const crear = (e: any, filas: object[]): Promise<any[]> => ds.getRepository(e).save(filas.map((f) => ({ ...f, orgId }))) as any;
  const hoy = hoyColombia();
  const mas = (d: number) => new Date(Date.parse(hoy) + d * 86_400_000).toISOString().slice(0, 10);
  const vigencia = Number(hoy.slice(0, 4)) - 1;

  const s = await crear(Sujeto, [
    { nombre: 'Municipio de Valle Sereno', nit: '890000001', tipo: 'Municipio', municipio: 'Valle Sereno', categoria: 'Sexta', presupuesto: 38_500_000_000, ultimaAuditoria: vigencia - 1, recursos: 4, hallazgos: 5, controlMicro: 4 },
    { nombre: 'ESE Hospital San Lucas del Río', nit: '890000002', tipo: 'ESE u hospital', municipio: 'Valle Sereno', categoria: '', presupuesto: 21_300_000_000, ultimaAuditoria: vigencia - 3, recursos: 3, hallazgos: 4, controlMicro: 4 },
    { nombre: 'Empresa de Servicios Públicos Aguas del Cerro', nit: '890000003', tipo: 'Servicios públicos', municipio: 'Alto Cerro', categoria: '', presupuesto: 9_800_000_000, ultimaAuditoria: vigencia - 1, recursos: 2, hallazgos: 2, controlMicro: 3 },
    { nombre: 'Personería de Alto Cerro', nit: '890000004', tipo: 'Personería', municipio: 'Alto Cerro', categoria: 'Sexta', presupuesto: 310_000_000, ultimaAuditoria: vigencia - 1, recursos: 1, hallazgos: 1, controlMicro: 2, ultimaFenecida: true },
    { nombre: 'Institución Universitaria del Llano Azul', nit: '890000005', tipo: 'Educación', municipio: 'Llano Azul', categoria: '', presupuesto: 27_900_000_000, ultimaAuditoria: 0, recursos: 0, hallazgos: 0, controlMicro: 0 },
  ]);

  const a = await crear(Auditoria, [
    {
      codigo: `AFGR-${vigencia + 1}-01`, sujetoId: s[0].id, tipo: 'AFGR', vigencia, fase: 'ejecucion', equipo: 'Laura Gómez (líder), Andrés Ruiz', inicio: mas(-60), fin: mas(45),
      objetivo: 'Emitir opinión sobre los estados financieros y conceptuar sobre la gestión presupuestal y los resultados de la vigencia.',
      alcance: `Estados financieros, ejecución presupuestal, plan de acción y contratación de la vigencia ${vigencia}.`,
      datos: { afgr: { baseFinanciera: 64_200_000_000, basePresupuestal: 36_100_000_000, opinionAnterior: 2, cfiAnterior: 2, fenecimientoAnterior: 1, planeacion: 82, contractual: 71 } },
    },
    {
      codigo: `AC-${vigencia + 1}-01`, sujetoId: s[1].id, tipo: 'AC', vigencia, fase: 'planeacion', equipo: 'Marta Peña', inicio: mas(-10), fin: mas(80),
      objetivo: 'Evaluar el cumplimiento de las normas de contratación en la compra de medicamentos.', alcance: `Contratos de suministro de la vigencia ${vigencia}.`,
      datos: { ac: { materia: 'Contratación de medicamentos', base: 6_400_000_000 } },
    },
    {
      codigo: `AEF-${vigencia + 1}-01`, sujetoId: s[2].id, tipo: 'AEF', vigencia, fase: 'ejecucion', equipo: 'Andrés Ruiz', inicio: mas(-15), fin: mas(20),
      objetivo: 'Atender la denuncia sobre la compra de motobombas.', alcance: 'Contrato de suministro denunciado.',
      datos: { aef: { origen: 'Denuncia ciudadana', radicado: 'D-014', fechaRadicado: mas(-22), hechos: 'Se denuncia que dos motobombas pagadas no aparecen en el inventario.', enfoque: 'Cumplimiento', pasos: { procedencia: mas(-18), aprobacion: mas(-16) } } },
    },
  ]);
  const [afgr, ac] = a;
  await crear(Riesgo, [
    { auditoriaId: afgr.id, macroproceso: 'financiero', proceso: 'Propiedad, planta y equipo', descripcion: 'Bienes registrados sin inventario físico que los soporte.', recorrido: 'Se revisó el registro de tres compras, desde la factura hasta el inventario.', probabilidad: 3, impacto: 2, puntoFiscal: 6, control: 'Conciliación anual entre almacén y contabilidad', apropiado: 2, tipoControl: 2, frecuencia: 2, segregacion: 1, documentacion: 2, clase: 2, eficiencia: 2 },
    { auditoriaId: afgr.id, macroproceso: 'financiero', proceso: 'Cuentas por cobrar', descripcion: 'Cartera de impuesto predial prescrita sin depurar.', puntoFiscal: 51, probabilidad: 2, impacto: 2, control: 'Comité de sostenibilidad contable', apropiado: 1, tipoControl: 2, frecuencia: 2, segregacion: 1, documentacion: 1, clase: 2, eficiencia: 2 },
    { auditoriaId: afgr.id, macroproceso: 'presupuestal', proceso: 'Gestión contractual', descripcion: 'Pagos sin verificar la entrega de los bienes.', probabilidad: 2, impacto: 3, fraude: true, puntoFiscal: 23, control: 'Informe del supervisor antes de cada pago', apropiado: 1, tipoControl: 1, frecuencia: 1, segregacion: 2, documentacion: 2, clase: 2, eficiencia: 2 },
    { auditoriaId: ac.id, macroproceso: 'cumplimiento', proceso: 'Selección del contratista', descripcion: 'Uso de contratación directa sin justificación.', probabilidad: 2, impacto: 2 },
  ]);
  await crear(Fuente, [
    { auditoriaId: afgr.id, norma: 'Ley 80 de 1993', articulo: 'Art. 40, parágrafo', contenido: 'Los contratos no pueden adicionarse en más del 50% de su valor inicial, expresado en salarios mínimos.' },
    { auditoriaId: afgr.id, norma: 'Ley 1474 de 2011', articulo: 'Arts. 83 y 84', contenido: 'Supervisión e interventoría contractual.' },
  ]);
  const h = await crear(Hallazgo, [
    { auditoriaId: afgr.id, titulo: 'Bienes sin soporte en el inventario', condicion: 'La cuenta de propiedad, planta y equipo incluye maquinaria por $410.000.000 que no aparece en el inventario físico.', criterio: 'Resolución 533 de 2015 de la Contaduría General de la Nación.', causa: 'Almacén y contabilidad no concilian sus registros durante el año.', efecto: 'Los activos están sobrestimados en $410.000.000.', afecta: 'financiero', efectoTipo: 'incorreccion', efectoValor: 410_000_000, estado: 'observacion' },
    { auditoriaId: afgr.id, titulo: 'Pago de obra sin ejecutar', condicion: 'Se pagó el 100% del contrato OP-021 y la visita técnica encontró un avance del 74%.', criterio: 'Ley 1474 de 2011, arts. 83 y 84.', causa: 'La supervisión certificó cantidades sin medirlas en el sitio.', efecto: 'Posible daño al patrimonio público por $86.000.000.', fiscal: true, disciplinario: true, cuantia: 86_000_000, responsables: 'Supervisor del contrato; contratista', afecta: 'presupuestal', efectoTipo: 'incorreccion', efectoValor: 86_000_000, estado: 'hallazgo', respuesta: 'La entidad informó que el faltante se ejecutaría después.', analisis: 'La respuesta confirma que se pagó antes de recibir la obra. Se mantiene.', papeles: 'PT-001, PT-002' },
  ]);
  await crear(Accion, [
    { hallazgoId: h[1].id, accion: 'Medir en sitio las cantidades de obra antes de autorizar cada pago', meta: '100% de los pagos con acta de medición', responsable: 'Secretaría de Obras', inicio: mas(-120), fin: mas(-20), cumplimiento: 'total', efectividad: 'parcial', seguimiento: 'Se revisaron 8 pagos; 6 tenían acta completa.' },
    { hallazgoId: h[1].id, accion: 'Capacitar a los supervisores de contratos', meta: '20 supervisores capacitados', responsable: 'Talento Humano', inicio: mas(-30), fin: mas(60) },
    { hallazgoId: h[0].id, accion: 'Conciliar almacén y contabilidad cada trimestre', meta: '4 conciliaciones al año', responsable: 'Contabilidad', inicio: mas(-90), fin: mas(-5) },
  ]);
  await crear(Beneficio, [{ auditoriaId: afgr.id, tipo: 'recuperacion', descripcion: 'Reintegro del mayor valor pagado en el contrato OP-008.', valor: 12_400_000 }]);
  await crear(Papel, [{ auditoriaId: afgr.id, codigo: 'PT-001', nombre: 'Acta de visita técnica a la obra', contenido: 'Se midieron las cantidades ejecutadas y se compararon con el acta de pago final.', marcas: '✓ Verificado, Σ Sumado', referencias: '' },
    { auditoriaId: afgr.id, codigo: 'PT-002', nombre: 'Prueba de pagos del contrato OP-021', contenido: 'Se comparó el valor pagado con las cantidades medidas en la visita. Diferencia: $86.000.000.', marcas: '© Cotejado con el documento original, ≠ Presenta diferencias', referencias: 'PT-001' }]);
  await crear(Memoria, [{ auditoriaId: afgr.id, fecha: mas(-12), tema: 'Validación de observaciones', asistentes: 'Laura Gómez, Andrés Ruiz', desarrollo: 'El equipo revisó la evidencia de las dos observaciones y confirmó sus incidencias.', compromisos: 'Comunicar el informe preliminar.' }]);
  await crear(Actividad, [
    { nombre: 'Planeación de la auditoría', auditoriaId: afgr.id, responsable: 'Laura Gómez', inicio: mas(-60), fin: mas(-35), avance: 100 },
    { nombre: 'Pruebas de contratación', auditoriaId: afgr.id, responsable: 'Andrés Ruiz', inicio: mas(-34), fin: mas(-3), avance: 80 },
    { nombre: 'Informe preliminar', auditoriaId: afgr.id, responsable: 'Laura Gómez', inicio: mas(1), fin: mas(20), avance: 0 },
  ]);
  const f = (m: number, d: number) => `${vigencia}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const c = (numero: string, contratista: string, nit: string, objeto: string, modalidad: string, valorInicial: number, adiciones: number, pagado: number, avance: number, fecha: string, supervisor: string) =>
    ({ sujetoId: s[0].id, numero, contratista, nitContratista: nit, objeto, modalidad, valorInicial, adiciones, pagado, avance, fecha, supervisor });
  await crear(Contrato, [
    c('OP-021', 'Construcciones El Roble', '900000011', 'Pavimentación de la vía a la escuela', 'Selección abreviada', 330_000_000, 0, 330_000_000, 74, f(3, 12), 'Pedro Lara'),
    c('OP-034', 'Construcciones El Roble', '900000011', 'Mejoramiento del parque principal', 'Selección abreviada', 210_000_000, 126_000_000, 200_000_000, 65, f(5, 4), 'Pedro Lara'),
    c('SU-007', 'Papelería Central', '900000012', 'Suministro de papelería', 'Mínima cuantía', 27_000_000, 0, 27_000_000, 100, f(2, 3), 'Ana Díaz'),
    c('SU-011', 'Papelería Central', '900000012', 'Suministro de papelería', 'Mínima cuantía', 26_500_000, 0, 26_500_000, 100, f(3, 15), 'Ana Díaz'),
    c('PS-018', 'Jorge Mesa', '70000013', 'Apoyo jurídico', 'Contratación directa', 42_000_000, 0, 21_000_000, 50, f(1, 20), ''),
    c('LP-002', 'Consorcio Vías del Sur', '900000014', 'Construcción de placa huella', 'Licitación pública', 890_000_000, 120_000_000, 700_000_000, 72, f(6, 18), 'Pedro Lara'),
  ]);
}
