# CityFix

Reportes ciudadanos de incidencias urbanas en **Oaxaca de Juárez**: baches, luminarias apagadas, basura, fugas…
La ciudadanía reporta con foto y ubicación desde el celular (o la web) y el municipio los atiende desde un panel web.

```mermaid
flowchart LR
  M["App móvil<br/>Expo · React Native"] -->|REST + JWT| API
  W["Web<br/>React · Vite<br/>panel + vista ciudadana"] -->|/api| P["Proxy nginx"]
  P --> API
  API["API REST<br/>Express · Zod · Prisma"] --> DB[("PostgreSQL")]
  API --> F[["Fotos<br/>backend/uploads"]]
  S["shared/<br/>tipos, DTOs y schemas Zod"] -.-> M & W & API
```

## Roles

| Rol | Qué hace | Dónde |
|---|---|---|
| **Ciudadano** | Se registra, levanta reportes con foto y ubicación, sigue su avance y comenta | App móvil y `/mis-reportes` en la web |
| **Operador** | Atiende los reportes que tiene asignados: cambia su estado y comenta | Panel web |
| **Administrador** | Gestiona todos los reportes, asigna responsables y administra categorías y roles de usuarios | Panel web |

Solo la cuenta de ciudadano puede crear reportes. Para consultar la API hay que iniciar sesión.

## Estados del reporte

```mermaid
stateDiagram-v2
  [*] --> OPEN: el ciudadano reporta
  OPEN --> ASSIGNED: el admin asigna responsable
  ASSIGNED --> OPEN: se quita el responsable
  ASSIGNED --> IN_PROGRESS: operador o admin
  IN_PROGRESS --> RESOLVED: operador o admin
  ASSIGNED --> REJECTED: operador o admin
  IN_PROGRESS --> REJECTED: operador o admin
  RESOLVED --> [*]
  REJECTED --> [*]
```

El diagrama muestra el recorrido habitual. Operador y administrador también pueden corregir un estado a mano, con dos
límites: `ASSIGNED` exige responsable y `OPEN` exige que no lo haya. El operador solo cambia los reportes que tiene
asignados. Cada cambio de estado y de responsable queda en el historial.

## Modelo de datos

```mermaid
erDiagram
  User ||--o{ Report : "crea"
  User |o--o{ Report : "atiende"
  Category ||--o{ Report : "clasifica"
  Report ||--o{ Comment : "tiene"
  User ||--o{ Comment : "escribe"
  Report ||--o{ StatusHistory : "registra"
  User ||--o{ StatusHistory : "cambia"
  Report ||--o{ AssignmentHistory : "registra"
  User ||--o{ AssignmentHistory : "asigna"
  User ||--o{ RefreshToken : "abre sesión"

  User {
    uuid id
    string name
    string email
    string passwordHash
    Role role
  }
  Category {
    uuid id
    string name
  }
  Report {
    uuid id
    string title
    string description
    string imageUrl
    float latitude
    float longitude
    ReportStatus status
    uuid authorId
    uuid assigneeId
    uuid categoryId
    uuid clientId
    datetime createdAt
  }
  Comment {
    uuid id
    string content
    uuid reportId
    uuid authorId
  }
  StatusHistory {
    uuid id
    ReportStatus from
    ReportStatus to
    uuid changedBy
  }
  AssignmentHistory {
    uuid id
    uuid fromId
    uuid toId
    uuid changedById
    string reason
  }
  RefreshToken {
    uuid id
    string tokenHash
    string familyId
    datetime expiresAt
    datetime revokedAt
  }
```

## Estructura (monorepo con npm workspaces)

| Carpeta | Qué es | Documentación |
|---|---|---|
| [`backend/`](backend) | API REST: Express, Prisma (PostgreSQL), Zod, JWT con refresh rotatorio, subida de imágenes | [backend/README.md](backend/README.md) (referencia de la API) |
| [`web/`](web) | Panel del municipio y vista ciudadana: React, React Router, React Query, Redux Toolkit | [web/README.md](web/README.md) |
| [`shared/`](shared) | Tipos, DTOs y schemas Zod que usan backend y web (`@cityfix/shared`) | — |
| [`mobile/`](mobile) | App Expo (proyecto aparte, no es workspace) | [mobile/README.md](mobile/README.md) |
| [`proxy/`](proxy) | nginx de entrada del stack Docker | — |

## Arranque rápido

Requisitos: Node 22+, Docker (para PostgreSQL).

```bash
docker compose -f docker-compose.dev.yml up -d   # PostgreSQL en localhost:5432
npm install                                      # instala backend, web y shared
cp backend/.env.example backend/.env             # cambia JWT_ACCESS_SECRET (mín. 32 caracteres)
npm run db:migrate                               # crea las tablas
npm run db:seed                                  # categorías + cuentas de prueba
npm run db:seed:demo                             # opcional: 80 reportes de ejemplo en el mapa
```

En dos terminales:

```bash
npm run dev        # API en http://localhost:3000/api
```

```bash
npm run dev:web    # Web en http://localhost:5173
```

Cuentas de prueba que crea el seed (solo para desarrollo):

| Rol | Correo | Contraseña |
|---|---|---|
| Administrador | `admin@cityfix.local` | `Admin1234!` |
| Operador | `operador@cityfix.local` | `Operador1234!` |

Los ciudadanos se registran desde la app o en `/registro`.

`db:seed:demo` agrega reportes en Oaxaca de Juárez con historial, asignaciones y comentarios, más ciudadanos
(`maria@`, `juan@`, `ana@`, `carlos@`, `lucia@demo.cityfix.local`) y operadores (`pedro@`, `rosa@demo.cityfix.local`),
todos con la contraseña `Demo1234!`. Se puede correr varias veces sin duplicar. No usar en producción.

**App móvil:**

```bash
cd mobile && npm install && npx expo start
```

Copia `mobile/.env.example` a `mobile/.env` y define `EXPO_PUBLIC_API_URL` con la IP de tu computadora (p. ej. `http://192.168.1.20:3000/api`), no `localhost`,
para que el celular alcance la API.

## Scripts de la raíz

| Script | Qué hace |
|---|---|
| `npm run dev` / `npm run dev:web` | API / web en modo desarrollo |
| `npm run build` | Typecheck y build de todos los workspaces |
| `npm run lint` | ESLint (`backend`, `shared` y `web`) |
| `npm test` | Tests de backend (Supertest + BD aislada `cityfix_test`) y web (Vitest) |
| `npm run test:e2e` | E2E con Playwright contra backend y BD reales (`cityfix_e2e`) |
| `npm run db:migrate` / `npm run db:seed` | Migraciones y datos de prueba |

Cobertura (mínimo 80 %): `npm run test:coverage -w @cityfix/backend` y `npm run test:coverage -w @cityfix/web`.
El móvil tiene sus propios scripts: `lint`, `typecheck`, `test` y `test:coverage` dentro de `mobile/`.

## Docker

Stack completo con un comando. Solo el proxy publica un puerto (`http://localhost:8080`); la API ejecuta las
migraciones al arrancar.

```mermaid
flowchart LR
  N["Navegador"] -->|:8080| P["proxy (nginx)"]
  P -->|/api y /uploads| B["backend"]
  P -->|resto| W["web (nginx, estáticos)"]
  B --> D[("db (PostgreSQL)")]
```

```bash
cp .env.example .env        # define JWT_ACCESS_SECRET y POSTGRES_PASSWORD
docker compose up -d --build --wait
docker compose exec backend npm run db:seed                                  # categorías y cuentas de prueba
docker compose exec -e ALLOW_DEMO_SEED=true backend npm run db:seed:demo     # opcional, solo para una demo
```

- `JWT_ACCESS_SECRET` y `POSTGRES_PASSWORD` son obligatorios y no tienen valor por defecto. La contraseña va dentro
  de una URL, así que conviene generarla con `openssl rand -hex 24`.
- PostgreSQL fija la contraseña al crear el volumen. Si el stack ya se había levantado antes con otra, pon esa misma
  en `.env` o cambia la contraseña en la base; `docker compose down -v` también lo resuelve, pero borra datos y fotos.
- El proxy añade las cabeceras de seguridad, incluida la Content-Security-Policy (permite las teselas de OpenStreetMap
  y Esri), y pasa la IP real al backend (`TRUST_PROXY=1`) para el límite de peticiones.
- El stack sirve HTTP. Para exponerlo en internet hay que poner TLS delante.
- `docker-compose.yml` usa su propio proyecto (`cityfix-stack`); `docker-compose.dev.yml` es solo PostgreSQL para
  desarrollo, con otra base de datos.

## Cambios de esta entrega

- **Consultas más ligeras:** sólo se cuentan los comentarios de los reportes de la página; el mapa evita calcular un total que no usa.
- **Búsquedas más rápidas:** se agregan índices para título, descripción y orden por estado y fecha. La migración requiere `pg_trgm` en PostgreSQL.
- **Demo más fácil:** nuevos comandos para iniciar, cargar datos, comprobar y detener el entorno Docker.
- **Pruebas automáticas:** GitHub Actions prepara las bases de pruebas y comprueba la web y la API del stack.
- **Configuración local:** los scripts de datos leen `.env`; los secretos y registros locales quedan fuera de Git y de las imágenes.

Consulta la [guía breve de ejecución](devops/README.md).

## CI y publicación de imágenes

`.github/workflows/ci.yml` corre en cada pull request y en cada push a `main`: lint, build, tests con cobertura y E2E;
lint, tipos, tests y empaquetado de la app móvil; y el stack Docker completo probado a través del proxy.

En un push a `main`, si todo lo anterior pasa, publica las imágenes `cityfix-backend`, `cityfix-web` y `cityfix-proxy`
en GitHub Container Registry (etiquetas `latest` y el hash del commit). Es una entrega de imágenes: no arranca ningún
servidor. Para usarlas:

```bash
IMAGE_PREFIX=ghcr.io/yeisenk/cityfix docker compose pull backend web proxy
IMAGE_PREFIX=ghcr.io/yeisenk/cityfix docker compose up -d --no-build
```

Si los paquetes son privados hace falta `docker login ghcr.io` antes.

## Equipo y reglas de trabajo

| Área | Responsabilidad |
|---|---|
| Backend | API, autenticación, base de datos, tests de integración |
| Web | Panel del municipio, vista ciudadana, tests E2E |
| Móvil | App Expo: cámara, GPS, modo sin conexión |
| DevOps | Docker, compose, GitHub Actions, `shared/` |

- Cambios a `main` por pull request con al menos una revisión y CI en verde.
- Los cambios a `shared/` se avisan antes, porque afectan a backend, web y móvil.
- Después de hacer pull con migraciones nuevas: `npm run db:migrate` y `npm run db:seed`.

## Estado

| Parte | Estado |
|---|---|
| API (auth, reportes, categorías, comentarios, asignación, estadísticas, usuarios) | Listo (con tests de integración) |
| Web: panel del municipio y vista ciudadana | Listo (con tests unitarios y E2E) |
| Docker (proxy, web, backend y base de datos) | Listo |
| App móvil: auth, reportes con foto y GPS, mapa, comentarios y modo sin conexión | En pruebas en Android; iOS sin probar |
| Mapas interactivos en web (ciudadano y panel) y móvil | Listo |
| GitHub Actions: lint, tests, build, E2E, móvil, Docker y publicación de imágenes | Configurado |
