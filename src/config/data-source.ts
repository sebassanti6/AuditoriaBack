import 'reflect-metadata';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DataSource } from 'typeorm';
import { entidades } from '../entities';
import { env } from './env';

const enMemoria = env.dirDatos === ':memoria:';
if (!env.db.database && !enMemoria) mkdirSync(env.dirDatos, { recursive: true });

/** Con DB_NAME se usa MySQL; sin él, una base local en un archivo para poder trabajar sin instalar nada. */
export const AppDataSource = env.db.database
  ? new DataSource({
      type: 'mysql',
      ...env.db,
      synchronize: env.dbSincronizar,
      entities: entidades,
      migrations: [__dirname + '/../migrations/*.{js,ts}'],
    })
  : new DataSource({
      type: 'sqljs',
      ...(enMemoria ? {} : { location: join(env.dirDatos, 'local.sqlite'), autoSave: true }),
      synchronize: true,
      entities: entidades,
    });
