import { Router } from 'express';
import { Accion, Actividad, Auditoria, Beneficio, Contrato, Fuente, Hallazgo, Memoria, Papel, Riesgo, Sujeto } from '../entities';
import { crud, Regla, Reglas, repo } from '../servicios/crud';
import { falla } from '../servicios/errores';
import { inexistentes, partes } from '../dominio/referencias';

const texto = (nombre: string, max = 200, req = false): Regla => ({ t: 'texto', nombre, max, req });
const largo = (nombre: string) => texto(nombre, 15000);
const num = (nombre: string, max?: number, min = 0): Regla => ({ t: 'num', nombre, max, min });
const ent = (nombre: string, max: number, min = 0): Regla => ({ ...num(nombre, max, min), ent: true });
const bool = (nombre: string): Regla => ({ t: 'bool', nombre });
const fecha = (nombre: string, req = false): Regla => ({ t: 'fecha', nombre, req });
const op = (nombre: string, ops: string[], req = false): Regla => ({ t: 'opcion', nombre, op: ops, req });
const auditoriaId: Regla = { t: 'ref', ref: Auditoria, req: true, nombre: 'Auditoría' };
const VALOR_MAX = 1e15;

const ordenFechas = (d: any) => {
  if (d.inicio && d.fin && d.fin < d.inicio) falla(400, 'La fecha final no puede ser anterior a la inicial');
};

export const recursosRouter = Router();

recursosRouter.use('/sujetos', crud(Sujeto, {
  nombre: 'sujeto de control',
  reglas: {
    nombre: texto('Nombre', 200, true), nit: texto('NIT', 30), tipo: texto('Tipo', 60), municipio: texto('Municipio', 100),
    categoria: texto('Categoría', 20), presupuesto: num('Presupuesto', VALOR_MAX), ultimaAuditoria: ent('Última vigencia auditada', 2100),
    recursos: ent('Recursos', 5), hallazgos: ent('Hallazgos', 5), controlMicro: ent('Control micro', 5),
    ultimaFenecida: bool('Cuenta anterior fenecida'), ultimaConFiscales: bool('Hallazgos fiscales en la última auditoría'), observaciones: largo('Observaciones'),
  },
  dependientes: [
    { entidad: Auditoria, campo: 'sujetoId', nombre: 'auditorías registradas' },
    { entidad: Contrato, campo: 'sujetoId', nombre: 'contratos cargados' },
  ],
}));

recursosRouter.use('/actividades', crud(Actividad, {
  nombre: 'actividad', filtros: ['auditoriaId'], comprobar: ordenFechas,
  reglas: { nombre: texto('Actividad', 200, true), auditoriaId: { ...auditoriaId, req: false }, responsable: texto('Responsable'), inicio: fecha('Inicio', true), fin: fecha('Fin', true), avance: num('Avance', 100) },
}));

const DEPENDIENTES: [any, string][] = [
  [Riesgo, 'riesgos'], [Fuente, 'fuentes de criterio'], [Hallazgo, 'hallazgos'], [Beneficio, 'beneficios'],
  [Papel, 'papeles de trabajo'], [Memoria, 'mesas de trabajo'], [Actividad, 'actividades en el cronograma'],
];
recursosRouter.use('/auditorias', crud(Auditoria, {
  nombre: 'auditoría', filtros: ['sujetoId'],
  comprobar: (d) => {
    ordenFechas(d);
    if (d.liberado && d.comunicado && d.liberado < d.comunicado) falla(400, 'El informe final no puede ser anterior al preliminar');
  },
  reglas: {
    codigo: texto('Código', 40), sujetoId: { t: 'ref', ref: Sujeto, req: true, nombre: 'Sujeto de control' }, tipo: op('Tipo', ['AFGR', 'AD', 'AC', 'AEF'], true),
    vigencia: { ...ent('Vigencia', 2100, 1990), req: true }, objetivo: largo('Objetivo'), alcance: largo('Alcance'), equipo: texto('Equipo', 500),
    fase: { ...op('Fase', ['planeacion', 'ejecucion', 'informe', 'cierre']), def: 'planeacion' }, inicio: fecha('Inicio'), fin: fecha('Fin'),
    comunicado: fecha('Comunicación del informe preliminar'), prorroga: bool('Prórroga'), liberado: fecha('Liberación del informe final'), datos: { t: 'json' },
  },
  antesDeCrear: async (d, c) => {
    if (d.codigo) return;
    const anio = new Date().getFullYear();
    const usados = new Set((await repo(Auditoria).findBy({ orgId: c.org.id })).map((x: any) => x.codigo));
    for (let i = 1; !d.codigo; i++) {
      const codigo = `${d.tipo}-${anio}-${String(i).padStart(2, '0')}`;
      if (!usados.has(codigo)) d.codigo = codigo;
    }
  },
  antesDeActualizar: (actual, d) => {
    if (d.tipo && d.tipo !== actual.tipo) falla(400, 'El tipo de auditoría no se puede cambiar');
  },
  dependientes: DEPENDIENTES.map(([entidad, nombre]) => ({ entidad, campo: 'auditoriaId', nombre })),
}));

const nota = (n: string) => ent(n, 3);
recursosRouter.use('/riesgos', crud(Riesgo, {
  nombre: 'riesgo', filtros: ['auditoriaId'],
  reglas: {
    auditoriaId, macroproceso: op('Macroproceso', ['financiero', 'presupuestal', 'cumplimiento', 'desempeno'], true), proceso: texto('Proceso', 200, true),
    descripcion: largo('Riesgo'), recorrido: largo('Prueba de recorrido'), probabilidad: ent('Probabilidad', 3, 1), impacto: ent('Impacto', 3, 1), fraude: bool('Riesgo de fraude'), puntoFiscal: ent('Riesgo fiscal del catálogo', 51),
    control: largo('Control'), apropiado: nota('Control apropiado'), tipoControl: nota('Tipo de control'), frecuencia: nota('Frecuencia'),
    segregacion: nota('Segregación'), documentacion: nota('Documentación'), clase: nota('Clase'), eficiencia: nota('Eficiencia'),
  },
}));

recursosRouter.use('/fuentes', crud(Fuente, {
  nombre: 'fuente de criterio', filtros: ['auditoriaId'],
  reglas: { auditoriaId, norma: texto('Norma', 200, true), articulo: texto('Artículo'), contenido: largo('Contenido') },
}));

recursosRouter.use('/hallazgos', crud(Hallazgo, {
  nombre: 'hallazgo', filtros: ['auditoriaId'],
  reglas: {
    auditoriaId, titulo: texto('Título', 200, true), condicion: largo('Condición'), criterio: largo('Criterio'), causa: largo('Causa'), efecto: largo('Efecto'),
    fiscal: bool('Fiscal'), disciplinario: bool('Disciplinaria'), penal: bool('Penal'), sancionatorio: bool('Sancionatoria'), cuantia: num('Cuantía', VALOR_MAX),
    responsables: texto('Presuntos responsables', 500), afecta: { ...op('Afecta', ['ninguno', 'financiero', 'presupuestal']), def: 'ninguno' }, efectoTipo: { ...op('Tipo de efecto', ['incorreccion', 'imposibilidad']), def: 'incorreccion' },
    efectoValor: num('Valor del efecto', VALOR_MAX), cualitativo: bool('Material por su naturaleza'), estado: { ...op('Estado', ['observacion', 'hallazgo', 'desvirtuado']), def: 'observacion' },
    respuesta: largo('Respuesta'), analisis: largo('Análisis'), papeles: texto('Papeles que lo soportan', 300),
  },
  comprobar: async (d, c) => {
    if (d.papeles) {
      const codigos = (await repo(Papel).findBy({ orgId: c.org.id, auditoriaId: d.auditoriaId })).map((x: any) => x.codigo);
      const malos = inexistentes(d.papeles, codigos);
      if (malos.length) falla(400, `No existe en esta auditoría: ${malos.join(', ')}`);
      d.papeles = partes(d.papeles).join(', ');
    }
    // Un hallazgo queda en firme solo con sus cuatro elementos (num. 5.4.1.7).
    if (d.estado !== 'hallazgo') return;
    const faltan = [['condicion', 'condición'], ['criterio', 'criterio'], ['causa', 'causa'], ['efecto', 'efecto']].filter(([k]) => !d[k]?.trim()).map(([, n]) => n);
    if (faltan.length) falla(400, `Para dejarlo en firme falta: ${faltan.join(', ')}`);
    if (d.fiscal && !d.cuantia) falla(400, 'Un hallazgo fiscal en firme necesita la cuantía del daño');
  },
  dependientes: [{ entidad: Accion, campo: 'hallazgoId', nombre: 'acciones de mejoramiento' }],
}));

recursosRouter.use('/beneficios', crud(Beneficio, {
  nombre: 'beneficio', filtros: ['auditoriaId'],
  reglas: { auditoriaId, tipo: op('Tipo', ['ahorro', 'recuperacion', 'compensacion', 'cualificable'], true), descripcion: { ...largo('Descripción'), req: true }, valor: num('Valor', VALOR_MAX) },
}));

recursosRouter.use('/acciones', crud(Accion, {
  nombre: 'acción de mejoramiento', filtros: ['hallazgoId'], comprobar: ordenFechas,
  reglas: {
    hallazgoId: { t: 'ref', ref: Hallazgo, req: true, nombre: 'Hallazgo' }, accion: { ...largo('Acción'), req: true }, meta: texto('Meta', 500), responsable: texto('Responsable'),
    inicio: fecha('Inicio'), fin: fecha('Fecha límite', true), cumplimiento: op('Cumplimiento', ['total', 'parcial', 'no']), efectividad: op('Efectividad', ['total', 'parcial', 'no']), seguimiento: largo('Seguimiento'),
  },
}));

recursosRouter.use('/memorias', crud(Memoria, {
  nombre: 'mesa de trabajo', filtros: ['auditoriaId'],
  reglas: { auditoriaId, fecha: fecha('Fecha', true), tema: texto('Tema', 200, true), asistentes: texto('Asistentes', 500), desarrollo: largo('Desarrollo'), compromisos: largo('Compromisos') },
}));

const contrato: Reglas = {
  sujetoId: { t: 'ref', ref: Sujeto, req: true, nombre: 'Sujeto de control' }, numero: texto('Número', 100, true), contratista: texto('Contratista', 200, true), nitContratista: texto('NIT', 30),
  objeto: largo('Objeto'), modalidad: texto('Modalidad', 80), valorInicial: num('Valor inicial', VALOR_MAX), adiciones: num('Adiciones', VALOR_MAX), pagado: num('Pagado', VALOR_MAX),
  avance: num('Avance', 100), fecha: fecha('Fecha'), supervisor: texto('Supervisor'),
};
recursosRouter.use('/contratos', crud(Contrato, { nombre: 'contrato', filtros: ['sujetoId'], reglas: contrato }));
