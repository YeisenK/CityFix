# Guía breve de CityFix

## Qué cambia

- El listado cuenta comentarios sólo para los reportes de la página solicitada.
- El mapa deja de calcular un total que no utiliza.
- Tres índices ayudan a buscar por título y descripción, y a ordenar por estado y fecha.
- La demo tiene comandos sencillos y una comprobación automática de web y API.
- GitHub Actions prepara las bases de pruebas; los scripts de datos cargan `.env`.

La migración requiere `pg_trgm` y permiso para instalarlo en PostgreSQL. La creación de índices puede bloquear
escrituras: aplicarla sin tráfico o en una ventana de mantenimiento. No se cambian los contratos de `shared/`.

## Demo local

Con Node 22+ y Docker iniciado, desde la raíz:

```bash
npm run demo:up
npm run demo:seed
npm run demo:smoke
npm run demo:stop
```

Abrir http://localhost:8081. El entorno Docker es independiente; `demo:stop` conserva datos y fotos.
Los secretos se generan en `devops/.runtime/stack.env`, excluido de Git y de las imágenes. Conservar ese
archivo para reutilizar los volúmenes. Los resultados del smoke se guardan en `devops/.runtime/smoke.json`.

El seed es sólo para demo: crea 80 reportes ficticios y las cuentas `admin@cityfix.local` / `Admin1234!`
y `operador@cityfix.local` / `Operador1234!`. No usar esas cuentas en un sitio público.

## Pruebas

Instalar dependencias con `npm ci` y generar Prisma con `npx prisma generate --schema=backend/prisma/schema.prisma`.
Las bases locales `cityfix_test` y `cityfix_e2e` deben existir; nunca usar datos reales para las pruebas.
Con el contenedor de desarrollo, crear las que falten mediante `docker exec cityfix-db-1 createdb -U cityfix NOMBRE`.
GitHub Actions las crea en su entorno aislado.

```bash
npm run lint
npm run build
npm run test:coverage --workspace @cityfix/backend
npm run test:coverage --workspace @cityfix/web
npx playwright install chromium
npm run test:e2e
```

Las nuevas pruebas comparan los resultados anteriores y optimizados: filtros, páginas, comentarios y límite del mapa.

## Qué sigue pendiente

Antes de integrar: comprobar el CI remoto. Probar foto y ubicación en un celular físico. Para una URL pública,
elegir alojamiento, configurar HTTPS y conservar base de datos y fotos. GHCR publica imágenes; no aloja el sitio.
En la misma red puede abrirse `http://IP-DE-LA-COMPUTADORA:8081`; cámara y ubicación en web pueden requerir HTTPS.
