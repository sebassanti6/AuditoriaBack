import 'reflect-metadata';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import mysql from 'mysql2';
import { DataSource } from 'typeorm';
import { entidades } from '../entities';
import { env } from './env';

const enMemoria = env.dirDatos === ':memoria:';
if (!env.db.database && !enMemoria) mkdirSync(env.dirDatos, { recursive: true });

/** Las horas se guardan y se leen en UTC, sin depender de la zona horaria del servidor de base de datos. */
const mysqlEnUtc = {
  ...mysql,
  createPool: (o: mysql.PoolOptions) => {
    const pool = mysql.createPool(o);
    pool.on('connection', (c) => { c.query("SET time_zone = '+00:00'"); });
    return pool;
  },
};

/** Con DB_NAME se usa MySQL; sin él, una base local en un archivo para poder trabajar sin instalar nada. */
export const AppDataSource = env.db.database
  ? new DataSource({
      type: 'mysql',
      ...env.db,
      driver: mysqlEnUtc,
      timezone: 'Z',
      charset: 'utf8mb4',
      // Las tablas se crean en iniciarBase, después de fijar la codificación.
      synchronize: false,
      entities: entidades,
      migrations: [__dirname + '/../migrations/*.{js,ts}'],
    })
  : new DataSource({
      type: 'sqljs',
      ...(enMemoria ? {} : { location: join(env.dirDatos, 'local.sqlite'), autoSave: true }),
      synchronize: true,
      entities: entidades,
    });

/** Conecta y, si se pidió, crea o actualiza las tablas. */
export async function iniciarBase() {
  await AppDataSource.initialize();
  if (!env.db.database || !env.dbSincronizar) return;
  // Muchos servidores crean las bases en latin1, que no guarda símbolos como ✓ o Σ.
  await AppDataSource.query(`ALTER DATABASE \`${env.db.database.replace(/`/g, '``')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await AppDataSource.synchronize();
}
