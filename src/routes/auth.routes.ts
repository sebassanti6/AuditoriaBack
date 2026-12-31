import { Response, Router } from 'express';
import { AppDataSource } from '../config/data-source';
import { env } from '../config/env';
import { sembrarDemo } from '../dominio/demo';
import { Organizacion, Sesion, Usuario } from '../entities';
import { autenticar, ctx } from '../middlewares/auth.middleware';
import { cifrar, coincide, huella, nuevoToken } from '../servicios/claves';
import { falla } from '../servicios/errores';
import { repo, validar } from '../servicios/crud';

export const TIPOS_ORG = ['contraloria', 'sujeto', 'control_interno', 'consultora', 'independiente'];
const DURACION = 12 * 3_600_000;
const FALLOS_MAX = 8;
const VENTANA = 15 * 60_000;
const intentos = new Map<string, { n: number; hasta: number }>();

/** Limita los intentos por clave (correo o dirección) dentro de una ventana de 15 minutos. */
function contar(clave: string, max: number) {
  const ahora = Date.now();
  if (intentos.size > 5000) for (const [k, v] of intentos) if (v.hasta < ahora) intentos.delete(k);
  const v = intentos.get(clave);
  const actual = !v || v.hasta < ahora ? { n: 0, hasta: ahora + VENTANA } : v;
  if (actual.n >= max) falla(429, 'Demasiados intentos. Espera 15 minutos');
  actual.n++;
  intentos.set(clave, actual);
}

export const publico = (u: Usuario) => ({ id: u.id, nombre: u.nombre, correo: u.correo, rol: u.rol, activo: u.activo });
const perfil = (u: Usuario, o: Organizacion) => ({ usuario: publico(u), organizacion: { id: o.id, nombre: o.nombre, tipo: o.tipo, demo: o.demo }, ia: env.ia });

export function revisarCorreo(v: unknown): string {
  const correo = String(v ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo) || correo.length > 190) falla(400, 'Escribe un correo válido');
  return correo;
}
export function revisarClave(v: unknown): string {
  if (typeof v !== 'string' || v.length < 10) falla(400, 'La contraseña debe tener al menos 10 caracteres');
  if ((v as string).length > 200) falla(400, 'La contraseña es demasiado larga');
  return v as string;
}

async function abrirSesion(res: Response, u: Usuario, o: Organizacion, estado = 200) {
  const token = nuevoToken();
  await repo(Sesion).createQueryBuilder().delete().where('expira < :t', { t: Date.now() }).execute();
  await repo(Sesion).insert({ id: huella(token), usuarioId: u.id, expira: Date.now() + DURACION });
  res.status(estado).json({ token, ...perfil(u, o) });
}

export const authRouter = Router();

authRouter.get('/opciones', (_req, res) => { res.json({ demo: env.demo }); });

authRouter.post('/registro', async (req, res) => {
  contar(`registro:${req.ip}`, 20);
  const d = await validar(req.body, {
    organizacion: { t: 'texto', req: true, nombre: 'Organización' },
    tipo: { t: 'opcion', op: TIPOS_ORG, req: true, nombre: 'Tipo de organización' },
    nombre: { t: 'texto', req: true, nombre: 'Tu nombre' },
  }, 0, false);
  const correo = revisarCorreo(req.body?.correo);
  const clave = await cifrar(revisarClave(req.body?.clave));
  if (await repo(Usuario).existsBy({ correo })) falla(409, 'Ya existe una cuenta con ese correo');
  const org = await repo(Organizacion).save({ nombre: d.organizacion, tipo: d.tipo }) as Organizacion;
  const u = await repo(Usuario).save({ orgId: org.id, nombre: d.nombre, correo, clave, rol: 'admin', activo: true }) as Usuario;
  await abrirSesion(res, u, org, 201);
});

let senuelo: Promise<string> | undefined;
authRouter.post('/ingreso', async (req, res) => {
  const correo = String(req.body?.correo ?? '').trim().toLowerCase().slice(0, 190);
  contar(`ip:${req.ip}`, 60);
  contar(`correo:${correo}`, FALLOS_MAX);
  const u = await repo(Usuario).findOneBy({ correo }) as Usuario | null;
  // Se compara siempre, para que el tiempo de respuesta no revele si el correo existe.
  const bien = await coincide(String(req.body?.clave ?? '').slice(0, 200), u?.clave ?? await (senuelo ??= cifrar(nuevoToken())));
  if (!u || !bien || !u.activo) return falla(401, 'Correo o contraseña incorrectos');
  intentos.delete(`correo:${correo}`);
  await abrirSesion(res, u, await repo(Organizacion).findOneByOrFail({ id: u.orgId }) as Organizacion);
});

/** Espacio aislado con datos ficticios. La cuenta no tiene contraseña utilizable: vive lo que dura la sesión. */
authRouter.post('/demo', async (req, res) => {
  if (!env.demo) falla(404, 'La demostración no está disponible');
  contar(`demo:${req.ip}`, 20);
  const org = await repo(Organizacion).save({ nombre: 'Contraloría de demostración', tipo: 'contraloria', demo: true }) as Organizacion;
  const u = await repo(Usuario).save({ orgId: org.id, nombre: 'Usuario de demostración', correo: `demo-${org.id}-${nuevoToken().slice(0, 8).toLowerCase()}@demo.invalid`, clave: await cifrar(nuevoToken()), rol: 'admin', activo: true }) as Usuario;
  await sembrarDemo(AppDataSource, org.id);
  await abrirSesion(res, u, org, 201);
});

authRouter.get('/yo', autenticar, (_req, res) => { res.json(perfil(ctx(res).usuario, ctx(res).org)); });

authRouter.post('/salir', autenticar, async (_req, res) => {
  await repo(Sesion).delete({ id: ctx(res).sesionId });
  res.status(204).end();
});

authRouter.post('/clave', autenticar, async (req, res) => {
  const { usuario, sesionId } = ctx(res);
  contar(`correo:${usuario.correo}`, FALLOS_MAX);
  if (!(await coincide(String(req.body?.actual ?? ''), usuario.clave))) falla(400, 'La contraseña actual no es correcta');
  intentos.delete(`correo:${usuario.correo}`);
  await repo(Usuario).update({ id: usuario.id }, { clave: await cifrar(revisarClave(req.body?.nueva)) });
  await repo(Sesion).createQueryBuilder().delete().where('usuarioId = :u AND id <> :s', { u: usuario.id, s: sesionId }).execute();
  res.status(204).end();
});
