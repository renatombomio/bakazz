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

## Estado del código

- `src/components/comments/lib.ts`, `CommentThread.tsx` y `comment-thread.css` se copiaron del documento original. `CommentThread.tsx` no se ha editado.
- Wrappers de anime y debates preparados. El selector recibe `emojiDataSource` con los datos locales ya copiados por `prebuild`.
- Búsqueda nueva `/api/community/users`: requiere sesión, prefijo de username, máximo 5 resultados, escapa `\\`, `%` y `_`, y solo devuelve `id`, `username`, `displayName`, `avatarUrl`.
- El adaptador REST está preparado para el contrato canónico y conserva aliases temporales para compatibilidad con los endpoints antiguos.
- Los componentes de producción aún no se han sustituido: `AnimeComments.tsx` y el provisional de debates se mantienen hasta aprobar/aplicar las migraciones y adaptar los endpoints.
- No se ha ejecutado SQL, no se han modificado endpoints de comentarios, middleware, auth, `.env.local` ni Production.

## Verificación pendiente

- Revisar cada migración y rollback antes de autorizar.
- Tras la aplicación en Development, adaptar los endpoints con validación de `replyToUserId` dentro del mismo contexto/hilo, normalización a la raíz, validación de menciones (máximo 5), longitud Unicode y antispam.
- Sustituir ambos componentes, eliminar el provisional en un commit separado tras comprobar imports, ejecutar pruebas/build y buscar `\\n` literal.
- No fusionar a rama estable hasta que destinatario y menciones sobrevivan a recargar la Preview.