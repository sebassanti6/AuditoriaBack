import { app } from './app';
import { AppDataSource } from './config/data-source';
import { env } from './config/env';

async function iniciar(): Promise<void> {
  if (env.db.database) {
    await AppDataSource.initialize();
  } else {
    console.warn('DB_NAME sin configurar: el servidor arranca sin base de datos.');
  }
  app.listen(env.port, () => console.log(`API en http://localhost:${env.port}/api`));
}

iniciar().catch((error) => {
  console.error('No se pudo iniciar el servidor:', error);
  process.exit(1);
});
