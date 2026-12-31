import express, { Router } from 'express';
import { hoyColombia, sumarHabiles } from '../dominio/calendario';
import { analizarContratos, importarContratos } from '../dominio/contratos';
import { verificarCriterio } from '../dominio/criterios';
import { RIESGOS_FISCALES } from '../dominio/riesgosFiscales';
import { generarInforme, informeAnalitica, TIPOS_INFORME, TipoInforme } from '../dominio/informes';
import * as motor from '../dominio/motor';
import { PARAMETROS, revisarParametros, valores } from '../dominio/parametros';
import { Accion, Actividad, Auditoria, Beneficio, Bitacora, Contrato, Fuente, Hallazgo, Organizacion, Riesgo, Sesion, Sujeto, Usuario } from '../entities';
import { ctx, soloAdmin } from '../middlewares/auth.middleware';
import { cifrar } from '../servicios/claves';
import { anotar, buscar, repo } from '../servicios/crud';
import { falla } from '../servicios/errores';
import { conversar, interpretarAnalitica, redactarHallazgo } from '../servicios/ia';
import { publico, revisarClave, revisarCorreo } from './auth.routes';

export const analisisRouter = Router();
const r = analisisRouter;
const lista = <T>(e: any, where: object): Promise<T[]> => repo(e).find({ where, order: { id: 'ASC' } }) as any;

/** Plazos del proceso, en días hábiles de Colombia. */
function plazos(a: Auditoria, p: Record<string, number>) {
  const hitos: { nombre: string; fecha: string }[] = [];
  if (a.comunicado) hitos.push({ nombre: 'Respuesta del auditado', fecha: sumarHabiles(a.comunicado, p.diasRespuesta + (a.prorroga ? p.diasProrroga : 0)) });
  if (a.liberado) {
    const entrega = sumarHabiles(a.liberado, p.diasEntrega);
    hitos.push({ nombre: 'Entrega de hallazgos al área competente', fecha: entrega });
    hitos.push({ nombre: 'Traslado a las autoridades', fecha: sumarHabiles(entrega, p.diasTraslado) });
  }
  return hitos;
}

r.get('/matriz-riesgo', async (_req, res) => {
  const { org } = ctx(res);
  const p = valores(org.parametros);
  const vigencia = Number(hoyColombia().slice(0, 4)) - 1;
  const filas = (await lista<Sujeto>(Sujeto, { orgId: org.id })).map((s) => {
    const riesgo = motor.riesgoFiscal(s, p);
    return {
      ...s, puntaje: riesgo?.puntaje ?? null, nivel: riesgo?.nivel ?? null,
      // Num. 5.4.1.2: bajo riesgo, cuenta anterior fenecida, sin hallazgos fiscales; no aplica a departamentos.
      abreviada: riesgo?.nivel === 'Bajo' && s.ultimaFenecida && !s.ultimaConFiscales && !/departamento|gobernaci/i.test(s.tipo),
      // Num. 5.4.1.2: a los 3 años de rendida la cuenta sin auditoría se entiende fenecida.
      ficto: s.ultimaAuditoria > 0 && vigencia - s.ultimaAuditoria >= 3,
    };
  });
  res.json(filas.sort((a, b) => (b.puntaje ?? -1) - (a.puntaje ?? -1) || a.nombre.localeCompare(b.nombre)));
});

r.get('/auditorias/:id/evaluacion', async (req, res) => {
  const { org } = ctx(res);
  const p = valores(org.parametros);
  const a = await buscar<Auditoria>(Auditoria, req.params.id, org.id);
  const w = { orgId: org.id, auditoriaId: a.id };
  const [riesgos, hallazgos, fuentes] = await Promise.all([lista<Riesgo>(Riesgo, w), lista<Hallazgo>(Hallazgo, w), lista<Fuente>(Fuente, w)]);
  res.json({
    riesgos: Object.fromEntries(riesgos.map((x) => [x.id, motor.calificarRiesgo(x, p, a.tipo)])),
    cfi: motor.controlFiscalInterno(riesgos, p, a.tipo),
    afgr: a.tipo === 'AFGR' ? motor.evaluarAFGR(a.datos, riesgos, hallazgos, p) : null,
    ac: a.tipo === 'AC' ? motor.evaluarAC(a.datos, hallazgos, p) : null,
    ad: a.tipo === 'AD' ? motor.evaluarAD(a.datos) : null,
    criterios: Object.fromEntries(hallazgos.map((h) => [h.id, verificarCriterio(h.criterio ?? '', fuentes.map((f) => f.norma))])),
    plazos: plazos(a, p),
  });
});

r.get('/auditorias/:id/informe/:tipo', async (req, res) => {
  const { org } = ctx(res);
  const tipo = req.params.tipo as TipoInforme;
  if (!TIPOS_INFORME.includes(tipo)) falla(404, 'Ese informe no existe');
  const auditoria = await buscar<Auditoria>(Auditoria, req.params.id, org.id);
  const w = { orgId: org.id, auditoriaId: auditoria.id };
  const [sujeto, hallazgos, riesgos, beneficios] = await Promise.all([
    buscar<Sujeto>(Sujeto, auditoria.sujetoId, org.id), lista<Hallazgo>(Hallazgo, w), lista<Riesgo>(Riesgo, w), lista<Beneficio>(Beneficio, w),
  ]);
  res.json(generarInforme({ tipo, org, auditoria, sujeto, hallazgos, riesgos, beneficios, parametros: valores(org.parametros) }));
});

r.post('/muestreo', (req, res) => {
  const { poblacion, exito, confianza, error } = req.body ?? {};
  const N = Number(poblacion), P = Number(exito), E = Number(error);
  if (!Number.isInteger(N) || N < 1 || N > 1e9) falla(400, 'La población debe ser un número entero mayor que 0');
  if (!(P >= 90 && P <= 99)) falla(400, 'La proporción de éxito debe estar entre 90% y 99%');
  if (!(E >= 1 && E <= 10)) falla(400, 'El error muestral debe estar entre 1% y 10%');
  if (!motor.Z[String(confianza)]) falla(400, 'La confianza debe ser 90, 95 o 99');
  res.json({ muestra: motor.muestra(N, P, String(confianza), E) });
});

// ---------- Plan de mejoramiento y tablero ----------
async function datosPlan(orgId: number) {
  const [acciones, hallazgos, auditorias, sujetos] = await Promise.all([
    lista<Accion>(Accion, { orgId }), lista<Hallazgo>(Hallazgo, { orgId }), lista<Auditoria>(Auditoria, { orgId }), lista<Sujeto>(Sujeto, { orgId }),
  ]);
  return { acciones, hallazgos, auditorias, sujetos };
}

r.get('/mejoramiento', async (_req, res) => {
  const { org } = ctx(res);
  const p = valores(org.parametros);
  const hoy = hoyColombia();
  const d = await datosPlan(org.id);
  const porId = <T extends { id: number }>(l: T[]) => new Map(l.map((x) => [x.id, x]));
  const H = porId(d.hallazgos), A = porId(d.auditorias), S = porId(d.sujetos);
  const acciones = d.acciones.map((x) => {
    const h = H.get(x.hallazgoId), a = h && A.get(h.auditoriaId), s = a && S.get(a.sujetoId);
    return { ...x, estado: motor.estadoAccion(x, hoy), hallazgo: h?.titulo ?? '', auditoria: a?.codigo ?? '', auditoriaId: a?.id, sujetoId: s?.id ?? 0, sujeto: s?.nombre ?? '' };
  });
  const planes = d.sujetos.map((s) => ({ sujetoId: s.id, sujeto: s.nombre, ...motor.evaluarPlan(acciones.filter((x) => x.sujetoId === s.id), p, hoy) })).filter((x) => x.total);
  res.json({ acciones: acciones.sort((a, b) => a.fin.localeCompare(b.fin)), planes });
});

r.get('/tablero', async (_req, res) => {
  const { org } = ctx(res);
  const p = valores(org.parametros);
  const hoy = hoyColombia();
  const [d, riesgos, beneficios, actividades] = await Promise.all([
    datosPlan(org.id), lista<Riesgo>(Riesgo, { orgId: org.id }), lista<Beneficio>(Beneficio, { orgId: org.id }), lista<Actividad>(Actividad, { orgId: org.id }),
  ]);
  const evaluadas = d.auditorias.map((a) => {
    const rs = riesgos.filter((x) => x.auditoriaId === a.id);
    const hs = d.hallazgos.filter((x) => x.auditoriaId === a.id);
    return { a, cfi: motor.controlFiscalInterno(rs, p, a.tipo), fen: a.tipo === 'AFGR' ? motor.evaluarAFGR(a.datos, rs, hs, p).fenecimiento : null };
  });
  const conFen = evaluadas.filter((x) => x.fen);
  const conCfi = evaluadas.filter((x) => x.cfi.puntaje !== null);
  const cfi = conCfi.length ? Math.round((conCfi.reduce((s, x) => s + x.cfi.puntaje!, 0) / conCfi.length) * 100) / 100 : null;
  const vigentes = d.hallazgos.filter((h) => h.estado !== 'desvirtuado');
  const nombre = (id: number) => d.sujetos.find((s) => s.id === id)?.nombre ?? '';
  const cuenta = (k: 'fiscal' | 'disciplinario' | 'penal' | 'sancionatorio') => vigentes.filter((h) => h[k]).length;

  const alertas: { texto: string; detalle: string; ruta: string; fecha: string; vencida: boolean }[] = [];
  const limite = new Date(Date.parse(hoy) + 15 * 86_400_000).toISOString().slice(0, 10);
  for (const a of d.auditorias) {
    if (a.fase === 'cierre') continue;
    for (const h of plazos(a, p)) if (h.fecha <= limite && (h.nombre !== 'Respuesta del auditado' || !a.liberado)) alertas.push({ texto: h.nombre, detalle: `${a.codigo}, ${nombre(a.sujetoId)}`, ruta: `/auditorias/${a.id}`, fecha: h.fecha, vencida: h.fecha < hoy });
  }
  for (const x of d.acciones) if (x.cumplimiento !== 'total' && x.fin <= limite) alertas.push({ texto: x.accion ?? '', detalle: 'Acción de mejoramiento', ruta: '/mejoramiento', fecha: x.fin, vencida: x.fin < hoy });
  for (const x of actividades) if (x.avance < 100 && x.fin <= limite) alertas.push({ texto: x.nombre, detalle: 'Actividad del cronograma', ruta: '/cronograma', fecha: x.fin, vencida: x.fin < hoy });

  res.json({
    sujetos: d.sujetos.length,
    sinCalificar: d.sujetos.filter((s) => !motor.riesgoFiscal(s, p)).length,
    auditorias: d.auditorias.length,
    fases: ['planeacion', 'ejecucion', 'informe', 'cierre'].map((f) => ({ fase: f, n: d.auditorias.filter((a) => a.fase === f).length })),
    fenecimiento: conFen.length ? { porcentaje: Math.round((conFen.filter((x) => x.fen === 'Fenece').length / conFen.length) * 100), evaluadas: conFen.length } : null,
    cfi: cfi === null ? null : { puntaje: cfi, concepto: motor.conceptoCfi(cfi, p), evaluadas: conCfi.length },
    beneficios: { valor: beneficios.filter((b) => b.tipo !== 'cualificable').reduce((s, b) => s + b.valor, 0), cualificables: beneficios.filter((b) => b.tipo === 'cualificable').length },
    hallazgos: { total: vigentes.length, enFirme: vigentes.filter((h) => h.estado === 'hallazgo').length, fiscal: cuenta('fiscal'), disciplinario: cuenta('disciplinario'), penal: cuenta('penal'), sancionatorio: cuenta('sancionatorio'), cuantia: vigentes.filter((h) => h.fiscal).reduce((s, h) => s + h.cuantia, 0) },
    plan: motor.evaluarPlan(d.acciones, p, hoy),
    alertas: alertas.sort((a, b) => a.fecha.localeCompare(b.fecha)),
  });
});

// ---------- Contratos ----------
r.get('/riesgos-fiscales', (_req, res) => { res.json(RIESGOS_FISCALES); });

async function analitica(org: Organizacion, sujetoId: unknown) {
  const s = await buscar<Sujeto>(Sujeto, sujetoId, org.id);
  const contratos = await lista<Contrato>(Contrato, { orgId: org.id, sujetoId: s.id });
  const modalidades = new Map<string, { n: number; valor: number }>();
  for (const c of contratos) {
    const m = modalidades.get(c.modalidad || 'Sin dato') ?? { n: 0, valor: 0 };
    modalidades.set(c.modalidad || 'Sin dato', { n: m.n + 1, valor: m.valor + c.valorInicial + c.adiciones });
  }
  return {
    sujeto: s, contratos, alertas: analizarContratos(contratos, valores(org.parametros)),
    total: contratos.reduce((x, c) => x + c.valorInicial + c.adiciones, 0),
    modalidades: [...modalidades].map(([nombre, m]) => ({ nombre, ...m })).sort((a, b) => b.valor - a.valor),
  };
}

r.get('/analitica/:sujetoId', async (req, res) => {
  const { sujeto, ...d } = await analitica(ctx(res).org, req.params.sujetoId);
  res.json(d);
});

r.get('/analitica/:sujetoId/informe', async (req, res) => {
  const { org } = ctx(res);
  res.json(informeAnalitica({ org, fecha: hoyColombia(), ...await analitica(org, req.params.sujetoId) }));
});

/** El mismo informe, con una lectura redactada por el asistente. */
r.post('/ia/analitica/:sujetoId', async (req, res) => {
  const { org, usuario } = ctx(res);
  const d = await analitica(org, req.params.sujetoId);
  if (!d.contratos.length) falla(400, 'No hay contratos cargados para analizar');
  limitar(usuario.id);
  const lectura = await interpretarAnalitica(d);
  res.json(informeAnalitica({ org, fecha: hoyColombia(), ...d, lectura }));
});

r.post('/analitica/:sujetoId/importar', express.text({ type: 'text/csv', limit: '10mb' }), async (req, res) => {
  const c = ctx(res);
  const s = await buscar<Sujeto>(Sujeto, req.params.sujetoId, c.org.id);
  if (typeof req.body !== 'string') falla(400, 'Envía un archivo CSV');
  const { contratos, errores } = importarContratos(req.body);
  if (!contratos.length) falla(400, errores.slice(0, 5).join('. ') || 'El archivo no tiene contratos');
  const previos = new Map((await lista<Contrato>(Contrato, { orgId: c.org.id, sujetoId: s.id })).map((x) => [x.numero, x]));
  const nuevos = contratos.filter((x) => !previos.has(x.numero)).length;
  await repo(Contrato).save(contratos.map((x) => ({ ...previos.get(x.numero), ...x, orgId: c.org.id, sujetoId: s.id })), { chunk: 200 });
  await anotar(c, 'importó', 'contratos', s.id);
  res.json({ nuevos, actualizados: contratos.length - nuevos, errores: errores.slice(0, 50), totalErrores: errores.length });
});

// ---------- Asistente ----------
const usos = new Map<number, { n: number; hasta: number }>();
function limitar(usuarioId: number) {
  const ahora = Date.now();
  const v = usos.get(usuarioId);
  const u = !v || v.hasta < ahora ? { n: 0, hasta: ahora + 3_600_000 } : v;
  if (++u.n > 40) falla(429, 'Llegaste al límite de consultas por hora');
  usos.set(usuarioId, u);
}

r.post('/ia/hallazgo', async (req, res) => {
  const { org, usuario } = ctx(res);
  const notas = String(req.body?.notas ?? '').trim();
  if (notas.length < 20) falla(400, 'Escribe un poco más de detalle en las notas');
  if (notas.length > 10000) falla(400, 'Las notas superan 10.000 caracteres');
  const a = await buscar<Auditoria>(Auditoria, req.body?.auditoriaId, org.id);
  limitar(usuario.id);
  const fuentes = await lista<Fuente>(Fuente, { orgId: org.id, auditoriaId: a.id });
  res.json(await redactarHallazgo(notas, fuentes.map((f) => `${f.norma}. ${f.articulo}. ${f.contenido ?? ''}`)));
});

r.post('/ia/consulta', async (req, res) => {
  const m = req.body?.mensajes;
  const bien = Array.isArray(m) && m.length > 0 && m.length <= 41 && m.every((x: any, i: number) =>
    x?.rol === (i % 2 ? 'asistente' : 'usuario') && typeof x.texto === 'string' && x.texto.trim() && x.texto.length <= 8000) && m.length % 2 === 1;
  if (!bien) falla(400, 'La conversación no es válida. Empieza una nueva');
  limitar(ctx(res).usuario.id);
  res.json({ texto: await conversar(m) });
});

// ---------- Configuración ----------
r.get('/parametros', (_req, res) => {
  const v = valores(ctx(res).org.parametros);
  res.json(PARAMETROS.map((x) => ({ ...x, inicial: x.valor, valor: v[x.clave] })));
});

r.put('/parametros', soloAdmin, async (req, res) => {
  const c = ctx(res);
  const v = { ...valores(c.org.parametros) };
  for (const x of PARAMETROS) if (req.body?.[x.clave] !== undefined) v[x.clave] = req.body[x.clave];
  const problema = revisarParametros(v);
  if (problema) falla(400, problema);
  const propios = Object.fromEntries(PARAMETROS.filter((x) => v[x.clave] !== x.valor).map((x) => [x.clave, v[x.clave]]));
  await repo(Organizacion).save({ ...c.org, parametros: propios });
  await anotar(c, 'modificó', 'reglas de cálculo', c.org.id);
  res.status(204).end();
});

r.get('/bitacora', soloAdmin, async (_req, res) => {
  res.json(await repo(Bitacora).find({ where: { orgId: ctx(res).org.id }, order: { id: 'DESC' }, take: 200 }));
});

const ROLES = ['admin', 'auditor', 'consulta'];
r.get('/usuarios', soloAdmin, async (_req, res) => {
  res.json((await lista<Usuario>(Usuario, { orgId: ctx(res).org.id })).map(publico));
});

r.post('/usuarios', soloAdmin, async (req, res) => {
  const c = ctx(res);
  const nombre = String(req.body?.nombre ?? '').trim().slice(0, 200);
  if (!nombre) falla(400, 'Falta el campo: Nombre');
  if (!ROLES.includes(req.body?.rol)) falla(400, 'Elige un rol');
  const correo = revisarCorreo(req.body?.correo);
  const clave = await cifrar(revisarClave(req.body?.clave));
  if (await repo(Usuario).existsBy({ correo })) falla(409, 'Ya existe una cuenta con ese correo');
  const u = await repo(Usuario).save({ orgId: c.org.id, nombre, correo, clave, rol: req.body.rol, activo: true }) as Usuario;
  await anotar(c, 'creó', 'usuario', u.id);
  res.status(201).json(publico(u));
});

r.put('/usuarios/:id', soloAdmin, async (req, res) => {
  const c = ctx(res);
  const u = await buscar<Usuario>(Usuario, req.params.id, c.org.id);
  if (u.id === c.usuario.id) falla(400, 'No puedes cambiar tu propio acceso');
  if (req.body?.rol !== undefined && !ROLES.includes(req.body.rol)) falla(400, 'Elige un rol');
  const activo = typeof req.body?.activo === 'boolean' ? req.body.activo : u.activo;
  await repo(Usuario).update({ id: u.id }, { rol: req.body?.rol ?? u.rol, activo });
  if (!activo) await repo(Sesion).delete({ usuarioId: u.id });
  await anotar(c, 'modificó', 'usuario', u.id);
  res.json(publico(await buscar<Usuario>(Usuario, u.id, c.org.id)));
});
