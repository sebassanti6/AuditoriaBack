import 'reflect-metadata';
import { AddressInfo } from 'node:net';
import { Server } from 'node:http';
import { afterAll, beforeAll } from 'vitest';
import { app } from '../app';
import { AppDataSource } from '../config/data-source';

let server: Server;
let url: string;
export const CLAVE = 'solo-para-pruebas-1';

export async function pedir(metodo: string, ruta: string, token = '', cuerpo?: unknown, cabeceras: Record<string, string> = {}) {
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
export const registrar = async (correo: string) =>
  (await pedir('POST', '/auth/registro', '', { organizacion: `Org ${correo}`, tipo: 'contraloria', nombre: 'Ana', correo, clave: CLAVE })).datos.token as string;

/** Levanta la API con una base en memoria. Cada archivo de pruebas tiene la suya. */
export function usarApi() {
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
}
