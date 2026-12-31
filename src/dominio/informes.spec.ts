import { describe, expect, it } from 'vitest';
import { generarInforme, TipoInforme } from './informes';
import { valores } from './parametros';

const org: any = { nombre: 'Contraloría X' };
const sujeto: any = { nombre: 'Municipio Y', nit: '' };
const auditoria = (tipo: string, datos: any = {}): any => ({ tipo, codigo: `${tipo}-1`, vigencia: 2025, objetivo: 'Objetivo', alcance: 'Alcance', equipo: 'Ana', datos });
const hallazgo = (x: object): any => ({
  titulo: 'H', condicion: 'c', criterio: 'Ley 80 de 1993', causa: 'k', efecto: 'e', estado: 'hallazgo', cuantia: 0, efectoValor: 0,
  afecta: 'ninguno', efectoTipo: 'incorreccion', respuesta: 'r', analisis: 'a', responsables: 'Alcalde', ...x,
});
const generar = (tipo: TipoInforme, a: any, hallazgos: any[] = [], beneficios: any[] = []) =>
  generarInforme({ tipo, org, sujeto, auditoria: a, hallazgos, riesgos: [], beneficios, parametros: valores(null) });
const titulos = (i: any) => i.secciones.map((s: any) => s.titulo);

describe('informes', () => {
  const varios = [
    hallazgo({ titulo: 'Abierta', estado: 'observacion' }), hallazgo({ titulo: 'Firme' }),
    hallazgo({ titulo: 'Fiscal', fiscal: true, cuantia: 1_500_000 }), hallazgo({ titulo: 'Desvirtuada', estado: 'desvirtuado', fiscal: true, cuantia: 9 }),
  ];
  const incluidos = (tipo: TipoInforme) => titulos(generar(tipo, auditoria('AC'), varios)).filter((t: string) => /^(Hallazgo|Observación) \d/.test(t));

  it('cada informe incluye solo lo que corresponde', () => {
    expect(incluidos('preliminar')).toEqual(['Observación 1. Abierta', 'Observación 2. Firme', 'Observación 3. Fiscal']);
    expect(incluidos('carta')).toHaveLength(3);
    expect(incluidos('final')).toEqual(['Hallazgo 1. Firme', 'Hallazgo 2. Fiscal']);
    expect(incluidos('traslado')).toEqual(['Hallazgo 1. Fiscal']);
  });

  it('avisa lo que falta y no lo inventa', () => {
    const i = generar('traslado', auditoria('AC'), [hallazgo({ fiscal: true, causa: ' ', responsables: '' })]);
    expect(i.avisos).toEqual(expect.arrayContaining(['Falta la causa de "H"', 'Falta los presuntos responsables de "H"', 'Falta la cuantía del daño en "H"']));
    expect(JSON.stringify(i.secciones)).toContain('[Pendiente: la causa de');
    expect(generar('final', auditoria('AC'), varios).avisos).toContain('Hay 1 observación sin decidir. No aparece en este documento');
    expect(generar('traslado', auditoria('AC')).avisos).toContain('No hay hallazgos fiscales en firme para trasladar');
  });

  it('suma solo la cuantía fiscal vigente', () => {
    const tabla = generar('final', auditoria('AC'), varios).secciones.find((s) => s.titulo === 'Tabla de hallazgos')!;
    expect(tabla.parrafos).toEqual(['Cuantía total con incidencia fiscal: $1.500.000.']);
    expect(tabla.tabla!.filas).toHaveLength(2);
  });

  it('agrega la sección propia de cada tipo de auditoría', () => {
    const concepto = generar('final', auditoria('AC', { ac: { base: 1e6 } })).secciones.find((s) => s.titulo === 'Concepto de cumplimiento');
    expect(concepto?.parrafos).toEqual(['Sin reservas']);
    const ad = generar('final', auditoria('AD', { ad: { preguntas: [{ pregunta: '¿Por qué?', criterio: 'Tasa' }] } }));
    expect(ad.modelo).toBe('Modelo 08-AD');
    expect(ad.secciones.find((s) => s.titulo === 'Preguntas y conclusiones')?.tabla?.filas).toEqual([['¿Por qué?', 'Tasa', 'Pendiente']]);
    expect(generar('final', auditoria('AD')).avisos).toContain('Falta registrar las preguntas de auditoría');
    expect(generar('final', auditoria('AEF', { aef: { hechos: 'Denuncia' } })).secciones.find((s) => s.titulo === 'Hechos relevantes')?.parrafos).toEqual(['Denuncia']);
    expect(titulos(generar('final', auditoria('AFGR')))).toContain('Opinión, conceptos y fenecimiento');
  });

  it('lleva beneficios solo en el final y siempre la nota de apoyo', () => {
    const b: any[] = [{ tipo: 'ahorro', descripcion: 'x', valor: 1000 }, { tipo: 'cualificable', descripcion: 'y', valor: 0 }];
    expect(generar('final', auditoria('AC'), [], b).secciones.find((s) => s.titulo === 'Beneficios del control fiscal')?.tabla?.filas).toEqual([['Ahorro', 'x', '$1.000'], ['Cualificable', 'y', '-']]);
    expect(titulos(generar('preliminar', auditoria('AC'), [], b))).not.toContain('Beneficios del control fiscal');
    expect(generar('carta', auditoria('AC')).nota).toContain('El pronunciamiento corresponde a la contraloría');
  });
});
