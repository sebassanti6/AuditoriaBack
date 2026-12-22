import { AddressInfo } from 'node:net';
import { Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { app } from './app';

describe('API', () => {
  let server: Server;
  let url: string;

  beforeAll(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
  });

  afterAll(() => {
    server.close();
  });

  it('responde en /health', async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'ok' });
  });

  it('devuelve 404 en JSON para rutas inexistentes', async () => {
    const res = await fetch(`${url}/no-existe`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ message: 'Ruta no encontrada' });
  });
});
