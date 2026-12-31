import express, { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { env } from '../config/env';
import { inexistentes, partes } from '../dominio/referencias';
import { Auditoria, Hallazgo, Papel, PapelVersion } from '../entities';
import { ctx } from '../middlewares/auth.middleware';
import { anotar, buscar, crud, repo } from '../servicios/crud';
import { falla } from '../servicios/errores';

const carpeta = resolve(env.dirDatos === ':memoria:' ? join(tmpdir(), 'auditoria-pruebas') : join(env.dirDatos, 'archivos'));
const CAMPOS = ['nombre', 'contenido', 'marcas', 'referencias', 'archivo', 'archivoNombre'] as const;

/** Una referencia cruzada debe llevar a otro papel de la misma auditoría. */
async function revisarReferencias(texto: string, auditoriaId: number, orgId: number, propio = '') {
  if (!texto) return;
  if (partes(texto).includes(propio)) falla(400, 'Un papel no puede citarse a sí mismo');
  const codigos = (await repo(Papel).findBy({ orgId, auditoriaId })).map((x: any) => x.codigo);
  const malos = inexistentes(texto, codigos);
  if (malos.length) falla(400, `No existe en esta auditoría: ${malos.join(', ')}`);
}

/** Guarda la versión actual antes de reemplazarla. */
async function archivar(p: Papel, autor: string) {
  const copia: any = { orgId: p.orgId, papelId: p.id, version: p.version, autor };
  for (const c of CAMPOS) copia[c] = p[c];
  await repo(PapelVersion).save(copia);
}

export const papelesRouter = Router();

papelesRouter.get('/:id/versiones', async (req, res) => {
  const p = await buscar<Papel>(Papel, req.params.id, ctx(res).org.id);
  res.json(await repo(PapelVersion).find({ where: { papelId: p.id, orgId: p.orgId }, order: { version: 'DESC' } }));
});

papelesRouter.put('/:id/archivo', express.raw({ type: () => true, limit: '15mb' }), async (req, res) => {
  const c = ctx(res);
  const p = await buscar<Papel>(Papel, req.params.id, c.org.id);
  if (!Buffer.isBuffer(req.body) || !req.body.length) falla(400, 'El archivo está vacío');
  let nombre = '';
  try { nombre = decodeURIComponent(String(req.headers['x-nombre'] ?? '')); } catch { falla(400, 'El nombre del archivo no es válido'); }
  nombre = nombre.replace(/[\x00-\x1f\\/:*?"<>|]/g, '_').trim().slice(-200) || 'archivo';
  await mkdir(carpeta, { recursive: true });
  const archivo = randomUUID();
  await writeFile(join(carpeta, archivo), req.body);
  await archivar(p, c.usuario.nombre);
  await repo(Papel).save({ ...p, archivo, archivoNombre: nombre, version: p.version + 1 });
  await anotar(c, 'adjuntó', 'papel de trabajo', p.id);
  res.json(await buscar(Papel, p.id, c.org.id));
});

/** ?version=2 descarga el archivo de una versión anterior. */
papelesRouter.get('/:id/archivo', async (req, res) => {
  const p = await buscar<Papel>(Papel, req.params.id, ctx(res).org.id);
  const v = Number(req.query.version);
  const fuente = v && v !== p.version ? await repo(PapelVersion).findOneBy({ papelId: p.id, orgId: p.orgId, version: v }) as PapelVersion | null : p;
  const ruta = fuente?.archivo ? join(carpeta, fuente.archivo) : '';
  if (!ruta || !existsSync(ruta)) return falla(404, 'El papel no tiene archivo adjunto');
  // Siempre como descarga: un HTML adjunto no debe ejecutarse en el sitio.
  res.setHeader('Content-Type', 'application/octet-stream');
  res.download(ruta, fuente!.archivoNombre, { dotfiles: 'allow' });
});

papelesRouter.use('/', crud(Papel, {
  nombre: 'papel de trabajo', filtros: ['auditoriaId'],
  reglas: {
    auditoriaId: { t: 'ref', ref: Auditoria, req: true, nombre: 'Auditoría' }, nombre: { t: 'texto', nombre: 'Nombre', req: true },
    contenido: { t: 'texto', nombre: 'Contenido', max: 15000 }, marcas: { t: 'texto', nombre: 'Marcas', max: 200 }, referencias: { t: 'texto', nombre: 'Referencias', max: 300 },
  },
  antesDeCrear: async (d, c) => {
    await revisarReferencias(d.referencias, d.auditoriaId, c.org.id);
    const previos = await repo(Papel).findBy({ orgId: c.org.id, auditoriaId: d.auditoriaId }) as Papel[];
    const ultimo = Math.max(0, ...previos.map((x) => Number(x.codigo.split('-').pop()) || 0));
    d.codigo = `PT-${String(ultimo + 1).padStart(3, '0')}`;
  },
  antesDeActualizar: async (actual, d, c) => {
    if (d.auditoriaId && d.auditoriaId !== actual.auditoriaId) falla(400, 'El papel no se puede mover a otra auditoría');
    if (d.referencias && d.referencias !== actual.referencias) await revisarReferencias(d.referencias, actual.auditoriaId, c.org.id, actual.codigo);
    if (!CAMPOS.some((k) => k in d && (d[k] ?? '') !== (actual[k] ?? ''))) return;
    await archivar(actual, c.usuario.nombre);
    d.version = actual.version + 1;
  },
  antesDeBorrar: async (p, c) => {
    const w = { orgId: c.org.id, auditoriaId: p.auditoriaId };
    const [papeles, hallazgos] = await Promise.all([repo(Papel).findBy(w), repo(Hallazgo).findBy(w)]) as [Papel[], Hallazgo[]];
    const citas = [...papeles.filter((x) => partes(x.referencias).includes(p.codigo)).map((x) => x.codigo), ...hallazgos.filter((h) => partes(h.papeles).includes(p.codigo)).map((h) => `"${h.titulo}"`)];
    if (citas.length) falla(409, `No se puede eliminar: lo citan ${citas.join(', ')}`);
  },
  despuesDeBorrar: async (p) => {
    const versiones = await repo(PapelVersion).findBy({ papelId: p.id, orgId: p.orgId }) as PapelVersion[];
    await repo(PapelVersion).delete({ papelId: p.id, orgId: p.orgId });
    for (const a of new Set([p.archivo, ...versiones.map((v) => v.archivo)])) if (a) await unlink(join(carpeta, a)).catch(() => undefined);
  },
}));
