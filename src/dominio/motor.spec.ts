import { describe, expect, it } from 'vitest';
import { festivos, sumarHabiles } from './calendario';
import { analizarContratos, importarContratos, leerFecha, leerNumero } from './contratos';
import { normasCitadas, verificarCriterio } from './criterios';
import * as m from './motor';
import { revisarParametros, valores } from './parametros';

const p = valores();
const riesgo = (x: object = {}): any => ({
  macroproceso: 'financiero', probabilidad: 2, impacto: 2, control: 'Conciliación mensual', apropiado: 1, tipoControl: 1,
  frecuencia: 1, segregacion: 1, documentacion: 1, clase: 1, eficiencia: 1, ...x,
});
const ef = (x: object = {}): any => ({ afecta: 'financiero', efectoTipo: 'incorreccion', efectoValor: 0, cualitativo: false, estado: 'hallazgo', ...x });

describe('matriz de riesgo fiscal', () => {
  it('pondera 50/25/25', () => {
    expect(m.riesgoFiscal({ recursos: 5, hallazgos: 3, controlMicro: 1 }, p)).toEqual({ puntaje: 70, nivel: 'Alto' });
    expect(m.riesgoFiscal({ recursos: 1, hallazgos: 5, controlMicro: 5 }, p)!.puntaje).toBe(60);
    expect(m.riesgoFiscal({ recursos: 0, hallazgos: 5, controlMicro: 5 }, p)).toBeNull();
  });
});

describe('controles y CFI', () => {
  it('aplica los pesos del diseño', () => {
    expect(m.disenoControl(riesgo(), p)).toBe(1);
    expect(m.disenoControl(riesgo({ apropiado: 3 }), p)).toBe(1.6);
    expect(m.disenoControl(riesgo({ control: '' }), p)).toBe(3);
    expect(m.disenoControl(riesgo({ clase: 0 }), p)).toBeNull();
  });
  it('pesa 25% diseño y 75% eficiencia; en cumplimiento, 20%', () => {
    expect(m.calificarRiesgo(riesgo({ eficiencia: 3 }), p).cfi).toBe(2.5);
    expect(m.calificarRiesgo(riesgo({ eficiencia: 3 }), p, 'AC').cfi).toBe(2.6);
  });
  it('respeta los límites de la tabla 2', () => {
    expect([1.5, 1.51, 1.99, 2].map((x) => m.conceptoCfi(x, p))).toEqual(['Eficiente', 'Con deficiencias', 'Con deficiencias', 'Ineficiente']);
  });
  it('no concluye con riesgos sin calificar', () => {
    expect(m.controlFiscalInterno([riesgo(), riesgo({ eficiencia: 0 })], p).concepto).toBeNull();
    expect(m.controlFiscalInterno([], p).concepto).toBeNull();
  });
});

describe('opinión (tabla 5)', () => {
  const op = (x: object) => m.opinion(100, { incorrecciones: 0, imposibilidades: 0, cualitativas: 0, ...x }, p).opinion;
  it('usa los múltiplos de la materialidad', () => {
    expect(op({ incorrecciones: 99 })).toBe('Sin salvedades');
    expect(op({ incorrecciones: 100 })).toBe('Con salvedades');
    expect(op({ incorrecciones: 500 })).toBe('Con salvedades');
    expect(op({ incorrecciones: 501 })).toBe('Negativa');
    expect(op({ incorrecciones: 200, imposibilidades: 400 })).toBe('Abstención');
  });
  it('tres incorrecciones cualitativas la vuelven generalizada', () => {
    expect(op({ cualitativas: 2 })).toBe('Con salvedades');
    expect(op({ cualitativas: 3 })).toBe('Negativa');
  });
  it('no cuenta lo desvirtuado', () => {
    expect(m.acumular([ef({ efectoValor: 10 }), ef({ efectoValor: 5, estado: 'desvirtuado' })], 'financiero').incorrecciones).toBe(10);
  });
});

describe('consolidado y fenecimiento (tablas 9 y 10)', () => {
  it('consolida', () => {
    expect(m.consolidar('Razonable', 'Con observaciones')).toBe('Razonable');
    expect(m.consolidar('Con salvedades', 'Con observaciones')).toBe('Con salvedades');
    expect(m.consolidar('Con salvedades', 'Desfavorable')).toBe('No razonable');
    expect(m.consolidar('Razonable', 'Desfavorable')).toBe('No razonable');
    expect(m.consolidar('Abstención', 'Desfavorable')).toBe('Abstención');
  });
  it('fenece solo en las cuatro combinaciones de la guía', () => {
    const ops = ['Sin salvedades', 'Con salvedades', 'Negativa', 'Abstención'] as const;
    const cons = ['Razonable', 'Con salvedades', 'No razonable', 'Abstención'] as const;
    expect(ops.map((o) => cons.map((c) => +m.fenece(o, c)).join('')).join(' ')).toBe('1100 1100 0000 0000');
  });
  it('concepto de gestión: 80 y 60', () => {
    expect([80, 79.9, 60, 59.9].map((x) => m.conceptoGestion(x, x, p).concepto))
      .toEqual(['Favorable', 'Con observaciones', 'Con observaciones', 'Desfavorable']);
  });
  it('sin datos no emite pronunciamiento', () => {
    const r = m.evaluarAFGR({}, [], [], p);
    expect(r.fenecimiento).toBeNull();
    expect(r.pendientes).toHaveLength(3);
  });
  it('caso completo', () => {
    const datos = { afgr: { baseFinanciera: 1000, basePresupuestal: 1000, opinionAnterior: 1, cfiAnterior: 1, fenecimientoAnterior: 1, planeacion: 90, contractual: 80 } };
    const rs = [riesgo({ probabilidad: 1, impacto: 1 }), riesgo({ probabilidad: 1, impacto: 1, macroproceso: 'presupuestal' })];
    const r = m.evaluarAFGR(datos, rs, [ef({ efectoValor: 40 })], p);
    expect(r.materialidadFinanciera).toMatchObject({ porcentaje: 1, planeacion: 10, ejecucion: 8 });
    expect(r.opinionFinanciera!.opinion).toBe('Con salvedades');
    expect(r.consolidado).toBe('Razonable');
    expect(r.fenecimiento).toBe('Fenece');
  });
});

describe('cumplimiento, plan de mejoramiento y muestreo', () => {
  it('conceptos de cumplimiento', () => {
    const c = (d: object, h: any[] = []) => m.evaluarAC({ ac: { base: 1000, ...d } }, h, p).concepto;
    expect(c({})).toBe('Sin reservas');
    expect(c({ limitacion: 'material' })).toBe('Con reservas');
    expect(c({ limitacion: 'generalizada' })).toBe('Abstención de concepto');
    expect(c({}, [ef({ cualitativo: true })])).toBe('Incumplimiento material con reserva');
    expect(c({ generalizado: true }, [ef({ efectoValor: 20 })])).toBe('Incumplimiento material adverso');
    expect(m.evaluarAC({}, [], p).concepto).toBeNull();
  });
  it('solo evalúa acciones terminadas', () => {
    const r = m.evaluarPlan([
      { fin: '2026-01-01', cumplimiento: 'total', efectividad: 'parcial' },
      { fin: '2027-01-01', cumplimiento: '', efectividad: '' },
    ], p, '2026-06-01');
    expect(r).toMatchObject({ evaluables: 1, evaluadas: 1, puntaje: 60, concepto: 'No cumple' });
  });
  it('tamaño de muestra', () => {
    expect(m.muestra(1000, 95, '95', 5)).toBe(69);
    expect(m.muestra(3, 90, '99', 1)).toBe(3);
  });
});

describe('calendario', () => {
  it('conoce los festivos de Colombia', () => {
    const f = festivos(2026);
    expect(f.size).toBe(18);
    for (const d of ['2026-01-12', '2026-04-02', '2026-04-03', '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-11-16']) expect(f.has(d)).toBe(true);
  });
  it('suma días hábiles', () => {
    expect(sumarHabiles('2026-04-01', 5)).toBe('2026-04-10');
    expect(sumarHabiles('2026-12-24', 5)).toBe('2027-01-04');
  });
});

describe('criterios', () => {
  it('reconoce la misma norma escrita distinto', () => {
    expect(normasCitadas('Ley 80 de 1993, Decreto Ley 403 de 2020 y Ley 80 de 1993')).toHaveLength(2);
    const r = verificarCriterio('Art. 40 de la Ley 80 de 1993; Decreto 1082 de 2015; Decreto 403', ['Ley 80 de 1993', 'Decreto Ley 403 de 2020']);
    expect(r.sinRegistrar).toEqual(['Decreto 1082 de 2015']);
    expect(verificarCriterio('El manual interno', []).sinNorma).toBe(true);
  });
});

describe('contratos', () => {
  const c = (x: object): any => ({ numero: '1', contratista: 'A', nitContratista: '', objeto: 'Papelería', modalidad: 'Mínima cuantía', valorInicial: 100, adiciones: 0, pagado: 0, avance: 0, fecha: '2026-01-10', supervisor: 'S', ...x });
  const reglas = (l: any[]) => analizarContratos(l, p).map((a) => a.regla);
  it('detecta adiciones, pagos y fraccionamiento', () => {
    expect(reglas([c({ adiciones: 50 })])).toEqual([]);
    expect(reglas([c({ adiciones: 51 })])).toEqual(['Adición por encima del tope']);
    expect(reglas([c({ pagado: 101, avance: 100 })])).toEqual(['Pago mayor al valor del contrato']);
    expect(reglas([c({}), c({ numero: '2', fecha: '2026-02-10' })])).toEqual(['Posible fraccionamiento']);
    expect(reglas([c({}), c({ numero: '2', fecha: '2026-09-10' })])).toEqual([]);
  });
  it('lee formatos colombianos', () => {
    expect(['$ 1.500.000', '1.500.000,50', '1500000.5', '1,500,000.50', '45,5', ''].map(leerNumero)).toEqual([1500000, 1500000.5, 1500000.5, 1500000.5, 45.5, 0]);
    expect([leerFecha('5/03/2026'), leerFecha('2026-02-30'), leerFecha('')]).toEqual(['2026-03-05', null, '']);
  });
  it('importa CSV e informa los errores', () => {
    const r = importarContratos('Número;Contratista;Objeto;Valor inicial;Fecha\nC-1;"Obras; S.A.";Vía;1.000.000;01/02/2026\nC-2;B;X;abc;\n;C;X;1;');
    expect(r.contratos).toHaveLength(1);
    expect(r.contratos[0]).toMatchObject({ contratista: 'Obras; S.A.', valorInicial: 1000000, fecha: '2026-02-01' });
    expect(r.errores).toHaveLength(2);
    expect(importarContratos('a;b\n1;2').errores[0]).toContain('Faltan columnas');
  });
});

it('los parámetros iniciales son coherentes', () => {
  expect(revisarParametros(p)).toBeNull();
  expect(revisarParametros({ ...p, pesoRecursos: 40 })).toContain('sumar 100');
});
