import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: { DIR_DATOS: ':memoria:', DB_NAME: process.env.PRUEBAS_DB ?? '', DB_SINCRONIZAR: 'true', DEMO_HABILITADA: 'true', IA_HABILITADA: 'false' },
    include: ['src/**/*.spec.ts'],
  },
});
