import { RequestHandler, Response } from 'express';
import { AppDataSource } from '../config/data-source';
import { Organizacion, Sesion, Usuario } from '../entities';
import { huella } from '../servicios/claves';
import { falla } from '../servicios/errores';

export type Rol = 'admin' | 'auditor' | 'consulta';
export interface Contexto {
  usuario: Usuario;
  org: Organizacion;
  sesionId: string;
}
export const ctx = (res: Response): Contexto => res.locals.ctx;

export const autenticar: RequestHandler = async (req, res, next) => {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) return falla(401, 'Inicia sesión para continuar');
  const sesionId = huella(token);
  const sesion = await AppDataSource.getRepository(Sesion).findOneBy({ id: sesionId });
  if (!sesion || sesion.expira < Date.now()) return falla(401, 'La sesión venció. Inicia sesión de nuevo');
  const usuario = await AppDataSource.getRepository(Usuario).findOneBy({ id: sesion.usuarioId, activo: true });
  if (!usuario) return falla(401, 'El usuario no está activo');
  const org = await AppDataSource.getRepository(Organizacion).findOneByOrFail({ id: usuario.orgId });
  res.locals.ctx = { usuario, org, sesionId } satisfies Contexto;
  next();
};

/** El rol "consulta" solo puede leer. */
export const soloLecturaParaConsulta: RequestHandler = (req, res, next) => {
  if (req.method !== 'GET' && ctx(res).usuario.rol === 'consulta') falla(403, 'Tu rol solo permite consultar');
  next();
};

export const soloAdmin: RequestHandler = (_req, res, next) => {
  if (ctx(res).usuario.rol !== 'admin') falla(403, 'Esta acción es solo para administradores');
  next();
};
