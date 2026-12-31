import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: { DIR_DATOS: ':memoria:', DB_NAME: '', DEMO_HABILITADA: 'true', IA_HABILITADA: 'false' },
    include: ['src/**/*.spec.ts'],
  },
});
