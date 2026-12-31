import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const derivar = promisify(scrypt) as (clave: string, sal: string, largo: number) => Promise<Buffer>;

export async function cifrar(clave: string): Promise<string> {
  const sal = randomBytes(16).toString('hex');
  return `${sal}:${(await derivar(clave, sal, 64)).toString('hex')}`;
}

export async function coincide(clave: string, guardada: string): Promise<boolean> {
  const [sal, hash] = guardada.split(':');
  if (!sal || !hash) return false;
  const esperado = Buffer.from(hash, 'hex');
  const obtenido = await derivar(clave, sal, 64);
  return esperado.length === obtenido.length && timingSafeEqual(esperado, obtenido);
}

export const nuevoToken = () => randomBytes(32).toString('base64url');
/** En la base solo se guarda el hash del token de sesión. */
export const huella = (token: string) => createHash('sha256').update(token).digest('hex');
