# Motor GAT - Back

API en Node.js, Express, TypeScript y TypeORM (MySQL).

```
npm install
copy .env.example .env
npm run dev
```

La API queda en `http://localhost:3004/api`; `GET /api/health` confirma que responde.

Otros comandos: `npm run build`, `npm start`, `npm test`.

## Base de datos

- **Para probar:** sin `DB_NAME` se usa un archivo local, `datos/local.sqlite`. No sirve para producción.
- **MySQL:** llena las variables `DB_*` y arranca la primera vez con `DB_SINCRONIZAR=true` para crear las tablas. Luego déjalo en `false`: con `true`, un cambio en las entidades puede borrar columnas. Esa primera vez también se fija la base en `utf8mb4`; el usuario necesita permiso para `ALTER DATABASE`.
- **Horas:** se guardan en UTC, sin importar la zona horaria del servidor de base de datos.
- **Pruebas sobre MySQL o MariaDB:** crea una base vacía solo para esto, define `PRUEBAS_DB` con su nombre y las variables `DB_*`, y corre `npm test -- --no-file-parallelism`.

Los archivos adjuntos se guardan en `DIR_DATOS`. Inclúyelos en las copias de seguridad.

## Asistente (opcional)

Está apagado. Para usarlo, pon `IA_HABILITADA=true` y configura las credenciales de Claude:

```
ant auth login   # o define ANTHROPIC_API_KEY
```

CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart

El texto que escriba el auditor y las normas registradas se envían a Anthropic. El modelo (`claude-opus-5-6`) exige retención de datos por 30 días. Revisa si la información reservada de tus auditorías puede salir de la entidad antes de activarlo.

## Estructura

- `src/dominio`: reglas de la GAT, plazos en días hábiles, análisis de contratos e informes. `parametros.ts` indica el origen de cada valor; los marcados "Por confirmar" no están en el texto de la guía.
- `src/entities`: tablas. Todas pertenecen a una organización.
- `src/servicios`, `src/routes`, `src/middlewares`: acceso, permisos y rutas.
