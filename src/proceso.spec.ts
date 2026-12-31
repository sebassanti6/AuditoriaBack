import { describe, expect, it } from 'vitest';
import { pedir, registrar, usarApi } from './pruebas/api';

usarApi();

describe('reglas del proceso', () => {
  const preparar = async (correo: string, tipo = 'AFGR', datos = {}) => {
    const t = await registrar(correo);
    const s = (await pedir('POST', '/sujetos', t, { nombre: 'M' })).datos;
    const a = (await pedir('POST', '/auditorias', t, { sujetoId: s.id, tipo, vigencia: 2025, ...datos })).datos;
    return { t, s, a };
  };

  it('no deja un hallazgo ni una fase sin estado', async () => {
    const { t, a } = await preparar('estado@prueba.test');
    const h = (await pedir('POST', '/hallazgos', t, { auditoriaId: a.id, titulo: 'H', estado: '' })).datos;
    expect(h.estado).toBe('observacion');
    expect((await pedir('PUT', `/hallazgos/${h.id}`, t, { estado: '' })).datos.estado).toBe('observacion');
    expect((await pedir('PUT', `/auditorias/${a.id}`, t, { fase: '' })).datos.fase).toBe('planeacion');
  });

  it('un efecto sin tipo también cuenta para la opinión', async () => {
    const { t, a } = await preparar('efecto@prueba.test');
    await pedir('POST', '/hallazgos', t, { auditoriaId: a.id, titulo: 'H', afecta: 'financiero', efectoTipo: '', efectoValor: 500 });
    const e = (await pedir('GET', `/auditorias/${a.id}/evaluacion`, t)).datos.afgr.efectosFinancieros;
    expect(e.incorrecciones + e.imposibilidades).toBe(500);
  });

  it('calcula plazos y revisa el orden de las fechas', async () => {
    const { t, a } = await preparar('plazos@prueba.test', 'AC', { comunicado: '2026-12-14', prorroga: true, liberado: '2026-12-28' });
    expect((await pedir('GET', `/auditorias/${a.id}/evaluacion`, t)).datos.plazos.map((x: any) => x.fecha)).toEqual(['2026-12-24', '2027-01-20', '2027-03-03']);
    expect((await pedir('PUT', `/auditorias/${a.id}`, t, { liberado: '2026-12-01' })).estado).toBe(400);
    expect((await pedir('PUT', `/auditorias/${a.id}`, t, { inicio: '2026-05-02', fin: '2026-05-01' })).estado).toBe(400);
    expect((await pedir('PUT', `/auditorias/${a.id}`, t, { tipo: 'AD' })).estado).toBe(400);
    expect((await pedir('GET', `/auditorias/${a.id}/informe/otro`, t)).estado).toBe(404);
  });

  it('numera las auditorías sin repetir', async () => {
    const { t, s, a } = await preparar('numeros@prueba.test', 'AD');
    const b = (await pedir('POST', '/auditorias', t, { sujetoId: s.id, tipo: 'AD', vigencia: 2025 })).datos;
    await pedir('DELETE', `/auditorias/${a.id}`, t);
    const c = (await pedir('POST', '/auditorias', t, { sujetoId: s.id, tipo: 'AD', vigencia: 2025 })).datos;
    expect(c.codigo).not.toBe(b.codigo);
  });

  it('un hallazgo con acciones no se borra; el plan se evalúa al vencer', async () => {
    const { t, a } = await preparar('plan@prueba.test');
    const h = (await pedir('POST', '/hallazgos', t, { auditoriaId: a.id, titulo: 'H' })).datos;
    await pedir('POST', '/acciones', t, { hallazgoId: h.id, accion: 'A', fin: '2020-01-01', cumplimiento: 'total', efectividad: 'parcial' });
    await pedir('POST', '/acciones', t, { hallazgoId: h.id, accion: 'B', fin: '2999-01-01' });
    expect((await pedir('DELETE', `/hallazgos/${h.id}`, t)).estado).toBe(409);
    const plan = (await pedir('GET', '/mejoramiento', t)).datos.planes[0];
    expect(plan).toMatchObject({ total: 2, evaluables: 1, evaluadas: 1, puntaje: 60, concepto: 'No cumple' });
  });

  it('el muestreo y el asistente validan lo que reciben', async () => {
    const { t } = await preparar('muestra@prueba.test');
    const m = (x: object) => pedir('POST', '/muestreo', t, { poblacion: 1000, exito: 95, confianza: '95', error: 5, ...x });
    expect((await m({})).datos).toEqual({ muestra: 69 });
    for (const x of [{ poblacion: 0 }, { poblacion: 1.5 }, { exito: 50 }, { error: 0 }, { confianza: '80' }]) expect((await m(x)).estado).toBe(400);
    expect((await pedir('POST', '/ia/hallazgo', t, { notas: 'corto' })).estado).toBe(400);
    expect((await pedir('POST', '/ia/consulta', t, { mensajes: [{ rol: 'asistente', texto: 'x' }] })).estado).toBe(400);
  });

  it('rechaza archivos vacíos', async () => {
    const { t, a } = await preparar('vacio@prueba.test');
    const p = (await pedir('POST', '/papeles', t, { auditoriaId: a.id, nombre: 'P' })).datos;
    expect((await pedir('PUT', `/papeles/${p.id}/archivo`, t)).estado).toBe(400);
    expect((await pedir('GET', `/papeles/${p.id}/archivo`, t)).estado).toBe(404);
  });
});
