import { describe, expect, it } from 'vitest';
import { AppDataSource } from './config/data-source';
import { Sesion, Usuario } from './entities';
import { huella } from './servicios/claves';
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

  it('las referencias cruzadas y los soportes llevan a papeles que existen', async () => {
    const { t, s, a } = await preparar('cruzadas@prueba.test');
    const otra = (await pedir('POST', '/auditorias', t, { sujetoId: s.id, tipo: 'AC', vigencia: 2025 })).datos;
    const papel = (nombre: string, x: object = {}) => pedir('POST', '/papeles', t, { auditoriaId: a.id, nombre, ...x });
    const uno = (await papel('Uno')).datos;
    expect((await papel('Malo', { referencias: 'PT-099' })).datos.message).toContain('PT-099');
    const dos = (await papel('Dos', { referencias: 'PT-001' })).datos;
    expect(dos.referencias).toBe('PT-001');
    expect((await pedir('PUT', `/papeles/${dos.id}`, t, { referencias: 'PT-002' })).estado).toBe(400);
    expect((await pedir('DELETE', `/papeles/${uno.id}`, t)).datos.message).toContain('PT-002');
    expect((await pedir('POST', '/hallazgos', t, { auditoriaId: otra.id, titulo: 'H', papeles: 'PT-001' })).estado).toBe(400);
    const h = (await pedir('POST', '/hallazgos', t, { auditoriaId: a.id, titulo: 'Soportado', papeles: 'PT-002, PT-002' })).datos;
    expect(h.papeles).toBe('PT-002');
    expect((await pedir('DELETE', `/papeles/${dos.id}`, t)).datos.message).toContain('Soportado');
    await pedir('PUT', `/hallazgos/${h.id}`, t, { papeles: '' });
    expect((await pedir('DELETE', `/papeles/${dos.id}`, t)).estado).toBe(204);
    expect((await pedir('DELETE', `/papeles/${uno.id}`, t)).estado).toBe(204);
  });

  it('un riesgo se asocia al catálogo de riesgos fiscales', async () => {
    const { t, a } = await preparar('catalogo@prueba.test');
    const lista = (await pedir('GET', '/riesgos-fiscales', t)).datos;
    expect(lista.map((x: any) => x.id).sort((x: number, y: number) => x - y)).toEqual(Array.from({ length: 51 }, (_, i) => i + 1));
    const r = (puntoFiscal: number) => pedir('POST', '/riesgos', t, { auditoriaId: a.id, macroproceso: 'financiero', proceso: 'P', probabilidad: 1, impacto: 1, puntoFiscal });
    expect((await r(6)).datos.puntoFiscal).toBe(6);
    expect((await r(52)).estado).toBe(400);
  });

  it('arma el informe de analítica y lo reserva a su organización', async () => {
    const { t, s } = await preparar('analitica@prueba.test');
    const ruta = `/analitica/${s.id}/informe`;
    expect((await pedir('GET', ruta, t)).datos.avisos).toEqual(['No hay contratos cargados para analizar']);
    expect((await pedir('POST', `/ia/analitica/${s.id}`, t)).estado).toBe(400);
    await pedir('POST', '/contratos', t, { sujetoId: s.id, numero: 'C-1', contratista: 'X', valorInicial: 100, pagado: 100, avance: 40, supervisor: 'S' });
    const i = (await pedir('GET', ruta, t)).datos;
    const senales = i.secciones.find((x: any) => x.titulo === 'Señales encontradas').tabla.filas;
    expect(senales).toHaveLength(1);
    expect(senales[0].at(-1)).toBe('Pago total con un alcance menor al contratado (n.º 33)');
    expect(JSON.stringify(i.secciones)).toContain('no prueba una irregularidad');
    expect(i.avisos).toContain('Hay 1 contrato sin fecha: no se revisa si hubo fraccionamiento');
    expect((await pedir('POST', `/ia/analitica/${s.id}`, t)).estado).toBe(503);
    expect((await pedir('GET', ruta, await registrar('ajeno3@prueba.test'))).estado).toBe(404);
  });

  it('guarda símbolos y tildes, y la hora de registro es la real', async () => {
    const { t, a } = await preparar('simbolos@prueba.test');
    const marcas = '✓ Verificado, Σ Sumado, ≠ Difiere, ñÁ 😀';
    const p = (await pedir('POST', '/papeles', t, { auditoriaId: a.id, nombre: 'Señal', marcas })).datos;
    expect(p.marcas).toBe(marcas);
    expect(Math.abs(Date.parse(p.creado) - Date.now())).toBeLessThan(60_000);
  });

  it('una sesión vencida o de un usuario sin acceso no entra', async () => {
    const { t } = await preparar('vencida@prueba.test');
    await AppDataSource.getRepository(Sesion).update({ id: huella(t) }, { expira: Date.now() - 1 });
    expect((await pedir('GET', '/sujetos', t)).datos.message).toContain('venció');
    await AppDataSource.getRepository(Sesion).update({ id: huella(t) }, { expira: Date.now() + 60_000 });
    await AppDataSource.getRepository(Usuario).update({ correo: 'vencida@prueba.test' }, { activo: false });
    expect((await pedir('GET', '/sujetos', t)).estado).toBe(401);
  });

  it('volver a arrancar no crea ni borra nada en las tablas', async () => {
    // MariaDB repite algunos CHANGE que dejan la columna igual.
    const consultas = (await AppDataSource.driver.createSchemaBuilder().log()).upQueries.map((q) => q.query);
    expect(consultas.filter((q) => !/^ALTER TABLE `\w+` CHANGE `(\w+)` `\1` text NULL$/.test(q))).toEqual([]);
  });
});
