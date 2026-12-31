import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../config/env', () => ({ env: { ia: true } }));
vi.stubEnv('ANTHROPIC_API_KEY', 'clave-de-prueba');
vi.stubEnv('ANTHROPIC_BASE_URL', 'http://anthropic.test');
// Ninguna prueba sale a la red: se responde aquí y se revisa la petición real del SDK.
const red = vi.fn();
vi.stubGlobal('fetch', red);
import { conversar, interpretarAnalitica, redactarHallazgo } from './ia';

const responder = (cuerpo: object, status = 200) => red.mockResolvedValueOnce(new Response(JSON.stringify(cuerpo), { status, headers: { 'content-type': 'application/json', 'x-should-retry': 'false' } }));
const mensaje = (text: string, stop_reason = 'end_turn') => responder({ id: 'm', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [{ type: 'text', text }], stop_reason, usage: { input_tokens: 1, output_tokens: 1 } });
const enviado = () => JSON.parse(red.mock.calls[0][1].body);
const completo = { titulo: 't', condicion: 'c', criterio: 'k', causa: 'x', efecto: 'e', faltantes: '' };

beforeEach(() => { red.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => undefined); });

describe('asistente', () => {
  it('redacta con esquema y separa notas de instrucciones', async () => {
    mensaje(JSON.stringify(completo));
    expect(await redactarHallazgo('Notas del auditor', ['Ley 80 de 1993'])).toEqual(completo);
    const e = enviado();
    expect(e.model).toBe('claude-opus-5-6');
    expect(e.output_config.format.type).toBe('json_schema');
    expect(e.messages[0].content).toContain('<notas>\nNotas del auditor\n</notas>');
    expect(e.system).not.toContain('Notas del auditor');
  });
  it('conserva los turnos de la conversación', async () => {
    mensaje(' Hola ');
    expect(await conversar([{ rol: 'usuario', texto: 'a' }, { rol: 'asistente', texto: 'b' }, { rol: 'usuario', texto: 'c' }])).toBe('Hola');
    expect(enviado().messages.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user']);
  });
  it('no entrega respuestas cortadas, rechazadas ni mal formadas', async () => {
    for (const motivo of ['max_tokens', 'refusal']) {
      mensaje('a medias', motivo);
      await expect(conversar([{ rol: 'usuario', texto: 'a' }])).rejects.toMatchObject({ status: 502 });
    }
    for (const malo of ['{"titulo":', '{"titulo":"solo"}', 'null']) {
      mensaje(malo);
      await expect(redactarHallazgo('n', [])).rejects.toMatchObject({ status: 502 });
    }
  });
  it.each([[401, 503], [429, 503], [500, 502]])('un error %i del servicio se explica con %i, sin detalles internos', async (origen, final) => {
    responder({ type: 'error', error: { type: 'x', message: 'detalle interno' } }, origen);
    const e: any = await conversar([{ rol: 'usuario', texto: 'a' }]).catch((x) => x);
    expect(e.status).toBe(final);
    expect(e.message).not.toContain('detalle interno');
  });
  it('la analítica sale agregada, sin nombres ni números de contrato', async () => {
    mensaje('Lectura');
    const alerta = { regla: 'Posible fraccionamiento', gravedad: 'Alta', riesgo: 'Sobrecostos', contratos: ['SECRETO-1', 'SECRETO-2'], detalle: 'Juan Reservado' };
    expect(await interpretarAnalitica({ contratos: [{ contratista: 'Juan Reservado' }], total: 5, modalidades: [{ nombre: 'Directa con Juan Reservado', n: 1, valor: 5 }, { nombre: 'Juan Reservado', n: 1, valor: 0 }], alertas: [alerta, alerta], sujeto: { nombre: 'Municipio Reservado' } } as any)).toBe('Lectura');
    const texto = red.mock.calls[0][1].body;
    expect(texto).not.toMatch(/SECRETO|Reservado/);
    expect(texto).toContain('Contratación directa');
    expect(JSON.parse(enviado().messages[0].content.split('\n')[1]).senales).toEqual([{ senal: 'Posible fraccionamiento', gravedad: 'Alta', riesgo: 'Sobrecostos', veces: 2, contratos: 4 }]);
  });
});
