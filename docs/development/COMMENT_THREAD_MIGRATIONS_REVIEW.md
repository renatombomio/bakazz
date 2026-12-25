# CommentThread — revisión de migraciones

**Estado: propuestas preparadas, no ejecutadas.** Proyecto objetivo: Supabase Development (`pakkdnfifrshqyqedpni`). Production no se ha consultado ni modificado.

Este documento complementa la propuesta anterior y refleja el brief vigente del 5 de diciembre. Las migraciones se deben revisar y autorizar individualmente. No se debe ejecutar ninguna hasta recibir autorización explícita para ese paso.

## Auditoría de Development (solo lectura, 2026-12-05)

| Tabla | Filas | Máximo actual | Sobre el límite nuevo |
|---|---:|---:|---:|
| `anime_comments` | 7 | 28 | 0 sobre 500 |
| `community_debate_comments` | 3 | 57 | 0 sobre 1000 |

Se verificaron también las políticas RLS, claves foráneas e índices actuales. `notifications.comment_id` es actualmente NOT NULL y solo referencia `anime_comments`; sus tipos permitidos son `comment_reply` y `comment_reaction`. `profiles` dispone de `id`, `name`, `aka`, `avatar_url` e `is_private`.

## Migración 1 — destinatario de respuesta y menciones

- SQL: `supabase/migrations/20261205090000_comment_reply_targets_and_mentions.sql`
- Marcha atrás: `supabase/rollback/20261205090000_comment_reply_targets_and_mentions.rollback.sql`

Contenido:
- Añade `reply_to_user_id` nullable a las dos tablas de comentarios, con FK a `profiles(id) ON DELETE SET NULL`.
- Crea `comment_mentions` con `anime_comment_id` y `debate_comment_id` opcionales, pero exactamente uno obligatorio mediante CHECK.
- Ambas referencias conservan integridad referencial con FK y `ON DELETE CASCADE`.
- Añade índices únicos por comentario/usuario y un índice para buscar menciones por usuario.
- Activa RLS, concede SELECT a `anon`/`authenticated`, INSERT solo a `authenticated`, y añade políticas para leer menciones solo en comentarios visibles y para insertar menciones únicamente en comentarios propios y hacia perfiles públicos.

Rollback: elimina políticas e índices al borrar la tabla, y después elimina las dos columnas y sus FKs. No elimina ni reescribe comentarios existentes.

## Migración 2 — notificaciones de debates y antispam transaccional

- SQL: `supabase/migrations/20261205091000_debate_comment_notifications_and_rate_limit.sql`
- Marcha atrás: `supabase/rollback/20261205091000_debate_comment_notifications_and_rate_limit.rollback.sql`

Contenido:
- Hace nullable `notifications.comment_id` y añade `debate_comment_id` con FK a `community_debate_comments`.
- Un CHECK exige exactamente un destino de comentario.
- Amplía los tipos con `comment_mention` y ajusta la regla de emoji: solo `comment_reaction` lleva emoji.
- Crea un trigger `BEFORE INSERT` para ambas tablas de comentarios. La función es `SECURITY INVOKER`, tiene `search_path` fijo, obtiene el autor exclusivamente mediante `auth.uid()`, rechaza usuarios nulos y toma `pg_advisory_xact_lock` por usuario/contexto antes de contar.
- El recuento cubre las filas del autor en los 60 segundos anteriores; el trigger se ejecuta en la misma transacción del INSERT, evitando el problema de un RPC que libera el lock antes de insertar.
- Revoca ejecución a `PUBLIC` y `anon`; concede ejecución a `authenticated`. No se añade infraestructura externa.

Rollback: se detiene expresamente si ya existen notificaciones de debates o menciones para no perderlas. Si no existen, elimina triggers/función, restaura las restricciones antiguas y vuelve a exigir `comment_id`.

## Migración 3 — límites NOT VALID

- SQL: `supabase/migrations/20261205092000_comment_content_limits_not_valid.sql`
- Marcha atrás: `supabase/rollback/20261205092000_comment_content_limits_not_valid.rollback.sql`

Reemplaza anime 1–1000 por 1–500 y debates 1–1500 por 1–1000 usando `NOT VALID`. PostgreSQL aplica inmediatamente estos límites a nuevas inserciones y actualizaciones, pero no escanea las filas antiguas al crear las restricciones.

Rollback: restaura los checks originales de 1000 y 1500 caracteres.

## Migración 4 — validación final separada

- SQL: `supabase/migrations/20261205093000_validate_comment_content_limits.sql`
- Marcha atrás: `supabase/rollback/20261205093000_validate_comment_content_limits.rollback.sql`

Solo ejecutar después de una consulta SELECT reciente que confirme que no hay filas fuera de los límites. Valida ambos checks. Su marcha atrás vuelve a crear los mismos checks en estado NOT VALID.

## Orden de autorización

1. Revisar y autorizar la migración 1. Aplicar solo en Development.
2. Revisar y autorizar la migración 2. Aplicar solo en Development.
3. Revisar y autorizar la migración 3. Aplicar solo en Development.
4. Hacer una nueva comprobación SELECT de longitudes y, solo si sigue limpia, autorizar la migración 4.

Las migraciones 1–3 son necesarias para el contrato nuevo de comentarios. La 4 es deliberadamente posterior y separada.

## Alcance no incluido en este lote

Según el brief actual, soft delete, reacciones de comentarios de debates, paginación por cursor, notificaciones de menciones y stickers quedan fuera de esta entrega. No se han añadido a estos SQL.

## Estado del código (actualización 2026-12-06 — VERSIÓN 5)

- Los tres archivos `src/components/comments/lib.ts`, `CommentThread.tsx` y `comment-thread.css` se reemplazaron con el contenido exacto del brief V5, sin reinterpretar su estructura.
- `nameOf` devuelve siempre `username`. El nombre del perfil no se representa en autores, respuestas ni sugerencias dentro del hilo. No se modificaron `rest-adapter.ts`, `AnimeCommentsIsland.tsx`, `DebateCommentsIsland.tsx` ni los tests existentes.
- El compositor de respuesta usa la anchura completa del hilo, sin la sangría visual de las respuestas; botones @ y emoji de 32 px, enviar de 40 px y cancelar de 32 px. El textarea crece hasta cuatro líneas y después hace scroll.
- La paleta del hilo es neutra: blanco, negro y grises. El botón de enviar activo y el corazón marcado son blancos; no se usa el acento rosa dentro del hilo.
- La cabecera del perfil propio y la del perfil público muestran `@username`, también después de guardar los cambios del perfil. El campo «Nombre» sigue disponible en el editor, pero no se usa como identidad visible.
- En la página de debate se eliminó el enlace «Todos los debates». El autor del debate ya se muestra como `@username`; las filas de debates relacionados solo muestran título y número de comentarios, no nombres de autor.
- El acento global no se eliminó. En la página de debate se sobrescribió localmente el selector de idioma de Navbar y el subrayado de navegación para que sean blancos; los enlaces de estado vacío también son blancos.
- Las pestañas externas mantienen el activo subrayado en blanco y la pestaña de relacionados solo aparece cuando hay resultados.
- Se mantienen los JSON locales de emojis `/emoji-data/{lang}/data.json`; no se ha añadido CDN.
- No se ejecutó SQL ni se tocaron Production, middleware, auth o `.env.local`.

## Verificación V5 (2026-12-06)

- Vercel Preview: READY, rama `feature/comment-thread-unification`, commit `21783ff65f1a5d49192f744d4f0c615bf5ecab37`.
- Preview: https://bakazz-bxxal8srs-rene-webs1.vercel.app
- `pnpm build`: completado correctamente en Node 24.22.3 / pnpm 11.28.12.
- Ocho aserciones independientes sobre las funciones puras del hilo pasaron: nombre visible por username, longitud Unicode, normalización a raíz, agrupación, participantes, búsqueda de mención, inserción de mención y renderizado de menciones validadas.
- El repositorio no contiene actualmente un archivo `lib.test.ts` ni una suite de pruebas de comentarios; no se afirma que se hayan ejecutado las ocho pruebas unitarias descritas en el brief.
- Chromium en Preview, viewport 390 px: la página de debate respondió HTTP 200; no existe el enlace de vuelta; el autor visible es `@ObitoUchiha`; `scrollWidth === innerWidth === 390`; el subrayado de ES es blanco; el escaneo de estilos calculados no encontró los colores rosas comprobados.
- La captura de comentarios se realizó en modo visitante. Las interacciones autenticadas, la escritura de respuesta, la mención automática tras guardar y el comportamiento con teclado iPhone requieren validación con una sesión real.
- El escaneo de secuencia literal `\\n` y `git diff --check` no devolvieron resultados en los archivos revisados.
- No fusionar a estable hasta completar la prueba autenticada de respuestas, menciones y recarga.
- Las migraciones y sus rollbacks continúan preparados y sin ejecutar.
