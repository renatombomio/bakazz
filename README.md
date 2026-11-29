# BAKAZZ — Anime Community

BAKAZZ es una plataforma y comunidad de anime independiente. Su objetivo es reunir en un mismo espacio el descubrimiento de series y películas, las colecciones personales, los perfiles, los debates y la conexión entre fans. BAKAZZ es la identidad actual y definitiva del proyecto; Renanime ya no es el nombre del producto ni de la marca.

- Sitio oficial: https://www.bakazz.com
- Repositorio: https://github.com/renatombomio/bakazz
- Rama de trabajo autorizada: `feature/renanime-2.0-workspace`

 > **Estado operativo (30-11-2026):** `feature/renanime-2.0-workspace` es la única rama autorizada para el desarrollo diario. `development` se conserva como entorno de desarrollo y `main` como rama principal. Las demás ramas antiguas se consideran prescindibles. No modificar ni desplegar producción sin aprobación explícita.


## Progreso y prioridades actuales

BAKAZZ se está consolidando como una comunidad de anime más sencilla, rápida, visible y sostenible. El trabajo actual se concentra en mejorar la experiencia de navegación y preparar una base técnica que pueda crecer sin añadir complejidad innecesaria.

### Avances recientes

- **Identidad y producto:** consolidación de la marca BAKAZZ y de su propuesta como comunidad para descubrir anime, compartir intereses y participar en conversaciones.
- **Experiencia de las fichas:** mejoras en la presentación de la información del anime y en el acceso a las acciones de usuario. Se está trabajando en una experiencia de acceso contextual para visitantes.
- **Sesión y biblioteca:** se está corrigiendo el comportamiento de la biblioteca para evitar peticiones innecesarias cuando no hay sesión y para tratar correctamente las sesiones caducadas.
- **Datos de anime:** existe un gateway de servidor para centralizar las peticiones a AniList. El siguiente paso es integrar de forma consistente las fichas y las franquicias con ese gateway y mejorar la caché, la deduplicación de peticiones y el control de concurrencia.
- **Simplificación:** se ha decidido eliminar por completo el reproductor musical y los recursos de audio asociados. BAKAZZ no tendrá reproductor ni música de fondo; el contenido audiovisual del sitio debe mantenerse sin sonido.
- **Infraestructura:** se documentaron criterios para escalar Vercel y Supabase según métricas reales, evitando aumentos de coste prematuros.

Estos avances no significan que todos los cambios estén ya integrados en esta rama: los PR abiertos deben revisarse y probarse antes de incorporarlos.

### Prioridades de trabajo

1. **Caché y rendimiento:** centralizar la carga de datos de anime en el servidor, reutilizar resultados, agrupar solicitudes simultáneas y gestionar correctamente límites y respuestas 429 de AniList. La caché persistente en base de datos requiere aprobación específica; hasta entonces, no introducir cambios de esquema ni precargas masivas.
2. **Experiencia de usuario:** simplificar las fichas, la navegación y los estados de visitante/autenticado; mantener una interfaz mobile-first, clara y consistente en español e inglés.
3. **Visibilidad:** mejorar la capacidad de descubrimiento de BAKAZZ mediante páginas de anime bien estructuradas, metadatos y enlaces compartibles, contenido indexable y una identidad coherente. Validar cada mejora sin perjudicar el rendimiento.
4. **Sostenibilidad:** controlar el consumo de AniList, las peticiones al backend, el rendimiento de la base de datos y los costes de infraestructura. Escalar únicamente cuando las métricas lo justifiquen.
5. **Calidad y estabilidad:** verificar cada cambio en Preview, revisar errores y evitar regresiones antes de integrar trabajo en la rama principal.

### Flujo de ramas

- `feature/renanime-2.0-workspace`: rama de trabajo autorizada y referencia para el desarrollo.
- `development`: se conserva para desarrollo.
- `main`: rama principal; no realizar cambios ni despliegues de producción sin autorización explícita.
- No crear ramas de trabajo adicionales salvo necesidad técnica justificada y autorización. Las ramas antiguas no forman parte del flujo activo.

### Pull requests en curso

Los PR #15 (carga centralizada y caché de fichas AniList), #16 (biblioteca y sesiones de visitantes) y #17 (hoja de acceso contextual desde una ficha) son trabajo pendiente de revisión e integración. No deben considerarse incorporados a `feature/renanime-2.0-workspace` hasta que se comprueben sus diferencias, dependencias y Preview y se integren expresamente.

## Antes de trabajar en el proyecto

Lee primero [AGENTS.md](./AGENTS.md) y, obligatoriamente, [AI_HANDOFF_AND_WORKFLOW.md](./docs/development/AI_HANDOFF_AND_WORKFLOW.md). Ese documento contiene las reglas de trabajo, arquitectura de rutas/autenticación, entornos, historial de incidencias, commits relevantes, pruebas y procedimiento para investigar errores. Las nuevas conversaciones deben consultar el repositorio antes de pedir al propietario que repita contexto.

## Funcionalidades del producto

- Descubrimiento de anime: recomendaciones, tendencias, temporada, próximos estrenos y títulos mejor valorados.
- Colección personal y lista de anime pendiente.
- Favoritos, géneros, fichas de anime y franquicias.
- Comunidad, perfiles públicos y debates.
- Interfaz en español e inglés.
- Diseño mobile-first.

Consulta `docs/product/` y `docs/MASTER_ROADMAP_RENANIME_WORLD_2.md` para las decisiones de producto existentes. La marca, el producto y la comunicación actuales utilizan exclusivamente el nombre BAKAZZ.

## Stack tecnológico

- Astro 7 con SSR y adaptador de Vercel.
- React 19, TypeScript y Tailwind CSS v4.
- Supabase Auth, PostgreSQL y `@supabase/ssr`.
- AniList y Jikan como fuentes de datos de anime.
- pnpm y Vitest.

Requisito de Node.js: `>=22.12.0`. Consulta `package.json` para los scripts disponibles.

## Desarrollo local

```bash
pnpm install --frozen-lockfile
pnpm dev
```

Astro suele servir el proyecto en `http://localhost:4321`.

Variables de entorno:
- Usa únicamente el entorno autorizado para la tarea.
- Preview debe apuntar a Supabase Development.
- No compartas, imprimas ni subas secretos.
- No leas ni modifiques `.env.local` salvo autorización explícita.
- Consulta [supabase-environments.md](./docs/development/supabase-environments.md).

## Comandos

| Comando | Descripción |
| --- | --- |
| `pnpm dev` | Servidor local |
| `pnpm build` | Compilación SSR |
| `pnpm preview` | Previsualización de build |
| `pnpm test` | Pruebas Vitest |

Antes de cerrar una tarea que cambie código, ejecuta cuando sea posible:

```bash
pnpm test
pnpm build
```

Indica siempre qué comandos se ejecutaron realmente. No declares una compilación o prueba como correcta sin evidencia.

## Seguridad y entornos

- Supabase Development: proyecto `pakkdnfifrshqyqedpni`.
- Supabase Production: entorno exclusivamente productivo; prohibido usarlo para pruebas.
- No ejecutar operaciones destructivas ni alterar datos existentes sin autorización.
- La colección personal del propietario es intocable.
- No modificar claves, OAuth, variables de Vercel, DNS ni configuración de producción sin autorización.
- Producción permanece en mantenimiento mediante `MAINTENANCE_MODE = true` en `src/middleware.ts`.

Detalles y reglas completas: [AI_HANDOFF_AND_WORKFLOW.md](./docs/development/AI_HANDOFF_AND_WORKFLOW.md) y documentación de `docs/security/`.

## Enlaces técnicos

- [Astro](https://docs.astro.build/)
- [Supabase Auth](https://supabase.com/docs/guides/auth)
- [Supabase SSR](https://supabase.com/docs/guides/auth/server-side)
- [Vercel](https://vercel.com/docs)
