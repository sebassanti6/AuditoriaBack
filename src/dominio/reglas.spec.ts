import { describe, expect, it } from 'vitest';
import { festivos, sumarHabiles } from './calendario';
import { analizarContratos, importarContratos, leerCsv, leerFecha, leerNumero } from './contratos';
import { normasCitadas, verificarCriterio } from './criterios';
import { calificarRiesgo, conceptoCfi, evaluarAD, materialidad, riesgoFiscal } from './motor';
import { PARAMETROS, revisarParametros, valores } from './parametros';

const p = valores(null);

describe('desempeño', () => {
  const criterios = { importancia: 5, rendicion: 4, impacto: 3, auditabilidad: 2, apoyo: 1, riesgos: 3 };
  it('prioriza con los seis criterios', () => {
    expect(evaluarAD({ ad: { criterios } })).toMatchObject({ prioridad: 60, calificados: 6 });
    expect(evaluarAD({ ad: { criterios: { ...criterios, riesgos: 0 } } })).toMatchObject({ prioridad: null, calificados: 5 });
    expect(evaluarAD({ ad: { criterios: { ...criterios, riesgos: 9 } } }).prioridad).toBeNull();
  });
  it('cuenta CREMA y soporta datos vacíos o dañados', () => {
    expect(evaluarAD({ ad: { preguntas: [{ pregunta: 'a', criterio: 'b', metodo: 'c', crema: { claro: true, medible: true } }, null] } }).preguntas)
      .toEqual([{ crema: 2, completa: true }, { crema: 0, completa: false }]);
    expect(evaluarAD(null)).toEqual({ prioridad: null, calificados: 0, preguntas: [] });
    expect(evaluarAD({ ad: { preguntas: 'x' } }).preguntas).toEqual([]);
  });
});

describe('riesgos y materialidad', () => {
  const r = (x: object): any => ({ probabilidad: 1, impacto: 1, control: 'c', apropiado: 1, tipoControl: 1, frecuencia: 1, segregacion: 1, documentacion: 1, clase: 1, eficiencia: 1, ...x });
  it.each([[1, 1, 'Bajo'], [1, 2, 'Bajo'], [1, 3, 'Medio'], [2, 2, 'Medio'], [2, 3, 'Alto'], [3, 3, 'Alto']])('riesgo inherente %i x %i es %s', (probabilidad, impacto, nivel) => {
    expect(calificarRiesgo(r({ probabilidad, impacto }), p).inherente).toBe(nivel);
  });
  it('un riesgo sin control queda inadecuado y en 3', () => {
    expect(calificarRiesgo(r({ control: '  ' }), p)).toMatchObject({ diseno: 3, disenoNivel: 'Inadecuado', cfi: 3 });
  });
  it('un control a medio calificar no produce resultado', () => {
    expect(calificarRiesgo(r({ clase: 0 }), p)).toMatchObject({ diseno: null, combinado: null, cfi: null });
    expect(calificarRiesgo(r({ eficiencia: 0 }), p).cfi).toBeNull();
  });
  it('clasifica los límites exactos del control fiscal interno', () => {
    expect([1, 1.5, 1.51, 1.99, 2, 3].map((x) => conceptoCfi(x, p))).toEqual(['Eficiente', 'Eficiente', 'Con deficiencias', 'Con deficiencias', 'Ineficiente', 'Ineficiente']);
  });
  it('a peores antecedentes, menor materialidad; el porcentaje propio manda', () => {
    const con = (n: number, ajuste?: number) => materialidad(1e9, { opinionAnterior: n, cfiAnterior: n, fenecimientoAnterior: n }, [r({})], p, 'Fin', ajuste);
    expect(con(1).planeacion).toBe(1e9 * p.mpMaxFin / 100);
    expect(con(3).planeacion!).toBeLessThan(con(1).planeacion!);
    expect(con(3, 2).planeacion).toBe(2e7);
    expect(con(1).ejecucion! / con(1).planeacion!).toBeGreaterThanOrEqual(0.6);
    expect(con(1).ejecucion! / con(1).planeacion!).toBeLessThanOrEqual(0.8);
  });
  it('sin calificar un componente no hay puntaje de la entidad', () => {
    expect(riesgoFiscal({ recursos: 5, hallazgos: 0, controlMicro: 5 }, p)).toBeNull();
    expect(riesgoFiscal({ recursos: 1, hallazgos: 1, controlMicro: 1 }, p)).toEqual({ puntaje: 20, nivel: 'Bajo' });
  });
});

describe('días hábiles', () => {
  it('coincide con el calendario oficial de 2026', () => {
    expect([...festivos(2026)].sort()).toEqual(['2026-01-01', '2026-01-12', '2026-03-23', '2026-04-02', '2026-04-03', '2026-05-01', '2026-05-18', '2026-06-08', '2026-06-15', '2026-06-29', '2026-07-20', '2026-08-07', '2026-08-17', '2026-10-12', '2026-11-02', '2026-11-16', '2026-12-08', '2026-12-25']);
  });
  it('salta fines de semana, festivos y cambio de año', () => {
    expect(sumarHabiles('2026-04-01', 1)).toBe('2026-04-06');
    expect(sumarHabiles('2026-12-14', 8)).toBe('2026-12-24');
    expect(sumarHabiles('2026-12-28', 15)).toBe('2027-01-20');
    expect(sumarHabiles('2026-05-05', 0)).toBe('2026-05-05');
  });
});

describe('normas', () => {
  it('distingue normas parecidas', () => {
    expect(verificarCriterio('Ley 80 de 1993', ['Ley 8 de 1993']).sinRegistrar).toEqual(['Ley 80 de 1993']);
    expect(verificarCriterio('Decreto 403 de 2020', ['Ley 403 de 2020']).sinRegistrar).toHaveLength(1);
    expect(verificarCriterio('Ley 1474 de 2011', ['Ley 1474 de 2012']).sinRegistrar).toHaveLength(1);
  });
  it('reconoce la Constitución y criterios sin norma', () => {
    expect(verificarCriterio('Constitución Política, art. 209', ['Constitucion politica']).sinRegistrar).toEqual([]);
    expect(verificarCriterio('El manual interno', []).sinNorma).toBe(true);
    expect(verificarCriterio('  ', []).sinNorma).toBe(false);
    expect(normasCitadas('Ley 80 de 1993 y la ley 80 de 1993')).toHaveLength(1);
  });
});

describe('contratos', () => {
  const c = (x: object) => ({ numero: '1', contratista: 'A', nitContratista: '1', objeto: 'Compra', modalidad: 'Mínima cuantía', valorInicial: 100, adiciones: 0, pagado: 0, avance: 0, fecha: '2025-01-01', supervisor: 'S', ...x });
  const reglas = (...l: object[]) => analizarContratos(l.map(c), p).map((a) => a.regla);
  it('no alerta en el límite exacto', () => {
    expect(reglas({ adiciones: 50 })).toEqual([]);
    expect(reglas({ adiciones: 51 })).toEqual(['Adición por encima del tope']);
    expect(reglas({ pagado: 100, avance: 100 })).toEqual([]);
    expect(reglas({ pagado: 101, avance: 100 })).toEqual(['Pago mayor al valor del contrato']);
  });
  it('el fraccionamiento exige mismo contratista, objeto y ventana, sin licitación', () => {
    const dos = (x: object) => reglas({}, { numero: '2', fecha: '2025-02-01', ...x });
    expect(dos({})).toEqual(['Posible fraccionamiento']);
    expect(dos({ objeto: 'Otro' })).toEqual([]);
    expect(dos({ nitContratista: '2' })).toEqual([]);
    expect(dos({ fecha: '2026-02-01' })).toEqual([]);
    expect(reglas({ modalidad: 'Licitación pública' }, { numero: '2', modalidad: 'Licitación pública' })).toEqual([]);
  });
  it('lee números y fechas en varios formatos', () => {
    expect(['$1.500.000', '1.500.000,50', '1,500,000.50', '1500000.5', '', '74%', '12,5'].map(leerNumero)).toEqual([1500000, 1500000.5, 1500000.5, 1500000.5, 0, 74, 12.5]);
    expect(['15/03/2025', '2025-3-5', '2025-03-05T00:00:00', '', '31/02/2025', 'ayer'].map(leerFecha)).toEqual(['2025-03-15', '2025-03-05', '2025-03-05', '', null, null]);
  });
  it('lee comillas, saltos de línea y separadores', () => {
    expect(leerCsv('\uFEFFa;b\r\n"x;1";"di ""hola""\ny"\r\n;\r\n')).toEqual([['a', 'b'], ['x;1', 'di "hola"\ny']]);
    expect(leerCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']]);
  });
  it('rechaza en el CSV lo mismo que rechaza el formulario', () => {
    const r = importarContratos('Número;Contratista;Valor;Avance\nA;;100;10\nB;X;100;150\nC;X;100;100\n;X;1;1');
    expect(r.contratos.map((x) => x.numero)).toEqual(['C']);
    expect(r.errores).toHaveLength(3);
  });
  it('explica columnas faltantes, archivo vacío y repetidos', () => {
    expect(importarContratos('').errores).toEqual(['El archivo está vacío']);
    expect(importarContratos('Objeto\nx').errores).toEqual(['Faltan columnas: Número, Contratista, Valor inicial']);
    const r = importarContratos('Número;Contratista;Valor\nA;X;1\nA;X;2');
    expect(r.contratos).toMatchObject([{ valorInicial: 2 }]);
    expect(r.errores[0]).toContain('repetido');
  });
});

describe('parámetros', () => {
  it('aplica los propios e ignora claves ajenas', () => {
    const v = valores({ pesoRecursos: 40, inventado: 1 } as any);
    expect(v.pesoRecursos).toBe(40);
    expect(v).not.toHaveProperty('inventado');
  });
  it('exige que los pesos sumen 100 y los rangos tengan orden', () => {
    expect(revisarParametros(p)).toBeNull();
    expect(revisarParametros({ ...p, pesoRecursos: 60 })).toContain('deben sumar 100 y suman 110');
    expect(revisarParametros({ ...p, riesgoMedio: 90 })).toContain('no puede ser mayor que');
  });
  it('rechaza valores que no son números o se salen del rango', () => {
    for (const malo of ['5', NaN, -1, 1e9, null]) expect(revisarParametros({ ...p, [PARAMETROS[0].clave]: malo } as any)).toBeTruthy();
  });
});
