import { app } from './app';
import { AppDataSource } from './config/data-source';
import { env } from './config/env';

async function iniciar(): Promise<void> {
  if (!env.db.database) console.warn(`DB_NAME sin configurar: se usa la base local de la carpeta "${env.dirDatos}".`);
  await AppDataSource.initialize();
  app.listen(env.port, () => console.log(`API en http://localhost:${env.port}/api`));
}

iniciar().catch((error) => {
  console.error('No se pudo iniciar el servidor:', error);
  process.exit(1);
});
