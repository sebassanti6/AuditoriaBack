import dotenv from 'dotenv';

dotenv.config({ quiet: true });

export const env = {
  port: Number(process.env.PORT ?? 3004),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:4200',
  dirDatos: process.env.DIR_DATOS || 'datos',
  dbSincronizar: process.env.DB_SINCRONIZAR === 'true',
  demo: process.env.DEMO_HABILITADA
    ? process.env.DEMO_HABILITADA === 'true'
    : process.env.NODE_ENV !== 'production',
  ia: process.env.IA_HABILITADA === 'true',
  db: {
    host: process.env.DB_HOST ?? 'localhost',
    port: Number(process.env.DB_PORT ?? 3306),
    username: process.env.DB_USERNAME ?? 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME ?? '',
  },
};
