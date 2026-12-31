import 'reflect-metadata';
import { AddressInfo } from 'node:net';
import { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from './app';
import { AppDataSource } from './config/data-source';

let server: Server;
let url: string;
const CLAVE = 'solo-para-pruebas-1';

async function pedir(metodo: string, ruta: string, token = '', cuerpo?: unknown, cabeceras: Record<string, string> = {}) {
  const crudo = typeof cuerpo === 'string';
  const res = await fetch(url + ruta, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo && !crudo ? { 'Content-Type': 'application/json' } : {}), ...cabeceras },
    body: cuerpo === undefined ? undefined : crudo ? cuerpo as string : JSON.stringify(cuerpo),
  });
  const texto = await res.text();
  let datos: any = texto;
  try { datos = JSON.parse(texto); } catch { /* descarga */ }
  return { estado: res.status, datos, res };
}
const registrar = async (correo: string) =>
  (await pedir('POST', '/auth/registro', '', { organizacion: `Org ${correo}`, tipo: 'contraloria', nombre: 'Ana', correo, clave: CLAVE })).datos.token as string;

beforeAll(async () => {
  await AppDataSource.initialize();
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});
afterAll(async () => {
  server.close();
  await AppDataSource.destroy();
});

describe('acceso', () => {
  it('responde en /health y protege lo demás', async () => {
    expect((await pedir('GET', '/health')).datos).toEqual({ status: 'ok' });
    expect((await pedir('GET', '/sujetos')).estado).toBe(401);
    const t = await registrar('rutas@prueba.test');
    expect(await pedir('GET', '/no-existe', t)).toMatchObject({ estado: 404, datos: { message: 'Ruta no encontrada' } });
  });

  it('ingresa, rechaza claves malas y cierra sesión', async () => {
    await registrar('ingreso@prueba.test');
    expect((await pedir('POST', '/auth/ingreso', '', { correo: 'ingreso@prueba.test', clave: 'otra' })).estado).toBe(401);
    const { datos } = await pedir('POST', '/auth/ingreso', '', { correo: 'INGRESO@prueba.test', clave: CLAVE });
    expect(JSON.stringify(datos)).not.toContain('"clave"');
    expect((await pedir('GET', '/auth/yo', datos.token)).estado).toBe(200);
    await pedir('POST', '/auth/salir', datos.token);
    expect((await pedir('GET', '/auth/yo', datos.token)).estado).toBe(401);
  });

  it('bloquea tras varios intentos', async () => {
    let ultimo = 0;
    for (let i = 0; i < 9; i++) ultimo = (await pedir('POST', '/auth/ingreso', '', { correo: 'nadie@prueba.test', clave: 'x' })).estado;
    expect(ultimo).toBe(429);
  });

  it('aísla los datos de cada organización', async () => {
    const [a, b] = [await registrar('a@prueba.test'), await registrar('b@prueba.test')];
    const s = (await pedir('POST', '/sujetos', a, { nombre: 'Municipio A', orgId: 999 })).datos;
    expect((await pedir('GET', '/sujetos', b)).datos).toEqual([]);
    for (const m of ['GET', 'PUT', 'DELETE']) expect((await pedir(m, `/sujetos/${s.id}`, b, m === 'PUT' ? { nombre: 'x' } : undefined)).estado).toBe(404);
    expect((await pedir('POST', '/auditorias', b, { sujetoId: s.id, tipo: 'AC', vigencia: 2025 })).estado).toBe(404);
    expect((await pedir('GET', '/sujetos', a)).datos).toHaveLength(1);
  });

  it('respeta los roles', async () => {
    const admin = await registrar('jefe@prueba.test');
    const nuevo = await pedir('POST', '/usuarios', admin, { nombre: 'Luis', correo: 'luis@prueba.test', clave: CLAVE, rol: 'consulta' });
    expect(nuevo.estado).toBe(201);
    const { token } = (await pedir('POST', '/auth/ingreso', '', { correo: 'luis@prueba.test', clave: CLAVE })).datos;
    expect((await pedir('GET', '/sujetos', token)).estado).toBe(200);
    expect((await pedir('POST', '/sujetos', token, { nombre: 'x' })).estado).toBe(403);
    expect((await pedir('GET', '/bitacora', token)).estado).toBe(403);
    await pedir('PUT', `/usuarios/${nuevo.datos.id}`, admin, { activo: false });
    expect((await pedir('GET', '/sujetos', token)).estado).toBe(401);
  });
});

describe('proceso auditor', () => {
  it('lleva una auditoría de principio a fin', async () => {
    const t = await registrar('proceso@prueba.test');
    const s = (await pedir('POST', '/sujetos', t, { nombre: 'Municipio', recursos: 5, hallazgos: 5, controlMicro: 5 })).datos;
    const a = (await pedir('POST', '/auditorias', t, { sujetoId: s.id, tipo: 'AFGR', vigencia: 2025, datos: { afgr: { baseFinanciera: 1e9, basePresupuestal: 1e9, opinionAnterior: 1, cfiAnterior: 1, fenecimientoAnterior: 1, planeacion: 90, contractual: 90 } } })).datos;
    expect(a.codigo).toMatch(/^AFGR-\d{4}-01$/);
    const bien = { apropiado: 1, tipoControl: 1, frecuencia: 1, segregacion: 1, documentacion: 1, clase: 1, eficiencia: 1, probabilidad: 1, impacto: 1, control: 'Sí' };
    for (const macroproceso of ['financiero', 'presupuestal']) expect((await pedir('POST', '/riesgos', t, { auditoriaId: a.id, macroproceso, proceso: 'P', ...bien })).estado).toBe(201);
    let ev = (await pedir('GET', `/auditorias/${a.id}/evaluacion`, t)).datos;
    expect(ev.cfi).toMatchObject({ puntaje: 1, concepto: 'Eficiente' });
    expect(ev.afgr.fenecimiento).toBe('Fenece');

    const h = (await pedir('POST', '/hallazgos', t, { auditoriaId: a.id, titulo: 'H', condicion: 'c', criterio: 'Ley 80 de 1993', afecta: 'financiero', efectoTipo: 'incorreccion', efectoValor: 6e7 })).datos;
    ev = (await pedir('GET', `/auditorias/${a.id}/evaluacion`, t)).datos;
    expect(ev.afgr).toMatchObject({ fenecimiento: 'No fenece', opinionFinanciera: { opinion: 'Negativa', veces: 6 } });
    expect(ev.criterios[h.id].sinRegistrar).toEqual(['Ley 80 de 1993']);

    expect((await pedir('PUT', `/hallazgos/${h.id}`, t, { estado: 'hallazgo' })).datos.message).toContain('causa');
    expect((await pedir('PUT', `/hallazgos/${h.id}`, t, { estado: 'hallazgo', causa: 'x', efecto: 'y', fiscal: true })).datos.message).toContain('cuantía');
    expect((await pedir('PUT', `/hallazgos/${h.id}`, t, { estado: 'hallazgo', causa: 'x', efecto: 'y', fiscal: true, cuantia: 100 })).estado).toBe(200);
    for (const tipo of ['preliminar', 'carta', 'final', 'traslado']) {
      const inf = (await pedir('GET', `/auditorias/${a.id}/informe/${tipo}`, t)).datos;
      expect(inf.secciones.some((x: any) => x.titulo === 'Condición')).toBe(true);
    }
    expect((await pedir('DELETE', `/sujetos/${s.id}`, t)).estado).toBe(409);
    expect((await pedir('DELETE', `/auditorias/${a.id}`, t)).datos.message).toContain('riesgos');
  });

  it('versiona papeles y sus archivos', async () => {
    const t = await registrar('papeles@prueba.test');
    const s = (await pedir('POST', '/sujetos', t, { nombre: 'M' })).datos;
    const a = (await pedir('POST', '/auditorias', t, { sujetoId: s.id, tipo: 'AC', vigencia: 2025 })).datos;
    const p = (await pedir('POST', '/papeles', t, { auditoriaId: a.id, nombre: 'Acta', contenido: 'uno' })).datos;
    expect(p).toMatchObject({ codigo: 'PT-001', version: 1 });
    expect((await pedir('PUT', `/papeles/${p.id}`, t, { nombre: 'Acta', contenido: 'uno' })).datos.version).toBe(1);
    expect((await pedir('PUT', `/papeles/${p.id}`, t, { contenido: 'dos' })).datos.version).toBe(2);
    for (const texto of ['v3', 'v4']) await pedir('PUT', `/papeles/${p.id}/archivo`, t, texto, { 'X-Nombre': encodeURIComponent('../año.txt'), 'Content-Type': 'text/plain' });
    const actual = await pedir('GET', `/papeles/${p.id}/archivo`, t);
    expect(actual.datos).toBe('v4');
    expect(actual.res.headers.get('content-type')).toContain('application/octet-stream');
    expect((await pedir('GET', `/papeles/${p.id}/archivo?version=3`, t)).datos).toBe('v3');
    expect((await pedir('GET', `/papeles/${p.id}/versiones`, t)).datos.map((v: any) => v.contenido)).toEqual(['dos', 'dos', 'uno']);
    const otro = await registrar('intruso@prueba.test');
    expect((await pedir('GET', `/papeles/${p.id}/archivo`, otro)).estado).toBe(404);
    expect((await pedir('DELETE', `/papeles/${p.id}`, t)).estado).toBe(204);
  });

  it('valida los datos de entrada', async () => {
    const t = await registrar('valida@prueba.test');
    const m = async (d: object) => (await pedir('POST', '/sujetos', t, d)).estado;
    expect([await m({}), await m({ nombre: 'x', presupuesto: -1 }), await m({ nombre: 'x', recursos: 6 }), await m({ nombre: 'x', presupuesto: 'abc' })]).toEqual([400, 400, 400, 400]);
    expect((await pedir('POST', '/actividades', t, { nombre: 'x', inicio: '2026-02-30', fin: '2026-03-01' })).estado).toBe(400);
    expect((await pedir('POST', '/sujetos', t, '{mal', { 'Content-Type': 'application/json' })).estado).toBe(400);
    expect((await pedir('GET', '/sujetos/abc', t)).estado).toBe(404);
  });
});

describe('demostración, contratos y reglas', () => {
  it('la demostración llena todos los módulos', async () => {
    const t = (await pedir('POST', '/auth/demo')).datos.token;
    const tablero = (await pedir('GET', '/tablero', t)).datos;
    expect(tablero).toMatchObject({ sujetos: 5, auditorias: 3, fenecimiento: { evaluadas: 1 } });
    expect(tablero.alertas.length).toBeGreaterThan(0);
    const matriz = (await pedir('GET', '/matriz-riesgo', t)).datos;
    expect(matriz[0]).toMatchObject({ nombre: 'Municipio de Valle Sereno', nivel: 'Alto', puntaje: 85 });
    expect(matriz.find((x: any) => x.nombre.startsWith('Personería')).abreviada).toBe(true);
    const an = (await pedir('GET', `/analitica/${matriz[0].id}`, t)).datos;
    expect(new Set(an.alertas.map((x: any) => x.regla))).toEqual(new Set(['Adición por encima del tope', 'Posible fraccionamiento', 'Pagos por delante del avance', 'Sin supervisor registrado', 'Concentración en un contratista']));
    const plan = (await pedir('GET', '/mejoramiento', t)).datos;
    expect(plan.planes[0]).toMatchObject({ total: 3, evaluables: 2, evaluadas: 1, concepto: null });
    expect((await pedir('POST', '/ia/consulta', t, { mensajes: [{ rol: 'usuario', texto: 'hola' }] })).estado).toBe(503);
  });

  it('importa y actualiza contratos', async () => {
    const t = await registrar('csv@prueba.test');
    const s = (await pedir('POST', '/sujetos', t, { nombre: 'M' })).datos;
    const subir = (x: string) => pedir('POST', `/analitica/${s.id}/importar`, t, x, { 'Content-Type': 'text/csv' });
    expect((await subir('Número;Contratista;Valor\nA1;X;1.000\nA2;Y;zz')).datos).toMatchObject({ nuevos: 1, actualizados: 0, totalErrores: 1 });
    expect((await subir('Número;Contratista;Valor\nA1;X;2.000')).datos).toMatchObject({ nuevos: 0, actualizados: 1 });
    expect((await pedir('GET', `/analitica/${s.id}`, t)).datos.total).toBe(2000);
    expect((await subir('x;y\n1;2')).estado).toBe(400);
  });

  it('guarda reglas propias y rechaza pesos que no suman 100', async () => {
    const t = await registrar('reglas@prueba.test');
    expect((await pedir('PUT', '/parametros', t, { pesoRecursos: 40 })).datos.message).toContain('sumar 100');
    expect((await pedir('PUT', '/parametros', t, { pesoRecursos: 40, pesoHallazgos: 35 })).estado).toBe(204);
    const p = (await pedir('GET', '/parametros', t)).datos.find((x: any) => x.clave === 'pesoRecursos');
    expect(p).toMatchObject({ valor: 40, inicial: 50 });
  });
});
