import { Router } from 'express';
import { EntityTarget } from 'typeorm';
import { AppDataSource } from '../config/data-source';
import { Bitacora } from '../entities';
import { Contexto, ctx } from '../middlewares/auth.middleware';
import { falla } from './errores';

export interface Regla {
  t: 'texto' | 'num' | 'bool' | 'fecha' | 'opcion' | 'json' | 'ref';
  req?: boolean;
  max?: number;
  min?: number;
  ent?: boolean;
  op?: string[];
  /** Valor que toma una opción si llega vacía. */
  def?: string;
  ref?: EntityTarget<any>;
  nombre?: string;
}
export type Reglas = Record<string, Regla>;

const esFecha = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) &&
  new Date(v).toISOString().startsWith(v);

export const repo = (e: EntityTarget<any>) => AppDataSource.getRepository(e);

export async function buscar<T = any>(entidad: EntityTarget<any>, id: unknown, orgId: number): Promise<T> {
  const n = Number(id);
  const fila = Number.isInteger(n) && n > 0 ? await repo(entidad).findOneBy({ id: n, orgId }) : null;
  return (fila ?? falla(404, 'El registro no existe')) as T;
}

export const anotar = (c: Contexto, accion: string, entidad: string, entidadId: number) =>
  repo(Bitacora).save({ orgId: c.org.id, usuario: c.usuario.nombre, accion, entidad, entidadId });

/** Solo deja pasar los campos declarados y verifica que las referencias sean de la misma organización. */
export async function validar(cuerpo: any, reglas: Reglas, orgId: number, parcial: boolean) {
  const limpio: Record<string, any> = {};
  for (const [campo, r] of Object.entries(reglas)) {
    const nombre = r.nombre ?? campo;
    let v = cuerpo?.[campo];
    if (v === undefined && parcial) continue;
    const vacio = v === undefined || v === null || v === '';
    if (vacio) {
      if (r.req) falla(400, `Falta el campo: ${nombre}`);
      if (v === undefined && !r.def) continue;
      v = r.t === 'num' || r.t === 'ref' ? 0 : r.t === 'bool' ? false : r.t === 'json' ? null : r.def ?? '';
      if (r.t === 'num' && r.min !== undefined && r.min > 0) falla(400, `Falta el campo: ${nombre}`);
    } else if (r.t === 'num') {
      v = Number(v);
      if (!Number.isFinite(v)) falla(400, `${nombre} debe ser un número`);
      if (r.ent && !Number.isInteger(v)) falla(400, `${nombre} debe ser un número entero`);
      if (v < (r.min ?? 0)) falla(400, `${nombre} no puede ser menor que ${r.min ?? 0}`);
      if (r.max !== undefined && v > r.max) falla(400, `${nombre} no puede ser mayor que ${r.max}`);
    } else if (r.t === 'bool') {
      v = v === true;
    } else if (r.t === 'fecha') {
      if (typeof v !== 'string' || !esFecha(v)) falla(400, `${nombre} no es una fecha válida`);
    } else if (r.t === 'opcion') {
      if (!r.op!.includes(v)) falla(400, `${nombre} no tiene un valor válido`);
    } else if (r.t === 'ref') {
      v = Number(v);
      if (v !== 0) await buscar(r.ref!, v, orgId);
      else if (r.req) falla(400, `Falta el campo: ${nombre}`);
    } else if (r.t === 'json') {
      if (typeof v !== 'object' || Array.isArray(v)) falla(400, `${nombre} no es válido`);
      if (JSON.stringify(v).length > 60000) falla(400, `${nombre} supera el tamaño permitido`);
    } else {
      v = String(v).trim();
      if (r.req && !v) falla(400, `Falta el campo: ${nombre}`);
      if (v.length > (r.max ?? 200)) falla(400, `${nombre} supera ${r.max ?? 200} caracteres`);
    }
    limpio[campo] = v;
  }
  return limpio;
}

interface Opciones {
  nombre: string;
  reglas: Reglas;
  /** Campos por los que se puede filtrar en la lista: ?auditoriaId=3 */
  filtros?: string[];
  /** Entidades que impiden borrar mientras existan registros. */
  dependientes?: { entidad: EntityTarget<any>; campo: string; nombre: string }[];
  comprobar?: (datos: any, c: Contexto) => void | Promise<void>;
  antesDeCrear?: (datos: any, c: Contexto) => void | Promise<void>;
  antesDeActualizar?: (actual: any, datos: any, c: Contexto) => void | Promise<void>;
  antesDeBorrar?: (fila: any, c: Contexto) => void | Promise<void>;
  despuesDeBorrar?: (fila: any, c: Contexto) => void | Promise<void>;
}

export function crud(entidad: EntityTarget<any>, o: Opciones): Router {
  const r = Router();

  r.get('/', async (req, res) => {
    const where: Record<string, any> = { orgId: ctx(res).org.id };
    for (const f of o.filtros ?? []) if (req.query[f] !== undefined) where[f] = Number(req.query[f]) || 0;
    res.json(await repo(entidad).find({ where, order: { id: 'ASC' } }));
  });

  r.get('/:id', async (req, res) => {
    res.json(await buscar(entidad, req.params.id, ctx(res).org.id));
  });

  r.post('/', async (req, res) => {
    const c = ctx(res);
    const datos = await validar(req.body, o.reglas, c.org.id, false);
    await o.comprobar?.(datos, c);
    await o.antesDeCrear?.(datos, c);
    const fila = await repo(entidad).save({ ...datos, orgId: c.org.id });
    await anotar(c, 'creó', o.nombre, fila.id);
    res.status(201).json(await buscar(entidad, fila.id, c.org.id));
  });

  r.put('/:id', async (req, res) => {
    const c = ctx(res);
    const actual = await buscar(entidad, req.params.id, c.org.id);
    const datos = await validar(req.body, o.reglas, c.org.id, true);
    await o.comprobar?.({ ...actual, ...datos }, c);
    await o.antesDeActualizar?.(actual, datos, c);
    await repo(entidad).save({ ...actual, ...datos });
    await anotar(c, 'modificó', o.nombre, actual.id);
    res.json(await buscar(entidad, actual.id, c.org.id));
  });

  r.delete('/:id', async (req, res) => {
    const c = ctx(res);
    const fila = await buscar(entidad, req.params.id, c.org.id);
    for (const d of o.dependientes ?? []) {
      if (await repo(d.entidad).countBy({ orgId: c.org.id, [d.campo]: fila.id })) {
        falla(409, `No se puede eliminar: tiene ${d.nombre}`);
      }
    }
    await o.antesDeBorrar?.(fila, c);
    await repo(entidad).delete({ id: fila.id, orgId: c.org.id });
    await o.despuesDeBorrar?.(fila, c);
    await anotar(c, 'eliminó', o.nombre, fila.id);
    res.status(204).end();
  });

  return r;
}
