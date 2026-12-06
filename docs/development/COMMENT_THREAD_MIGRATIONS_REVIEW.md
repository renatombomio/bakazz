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

## Estado del código (actualización 2026-12-06 — VERSIÓN 4)

- `src/components/comments/lib.ts`, `CommentThread.tsx` y `comment-thread.css` se han sustituido por los tres bloques exactos de la especificación VERSIÓN 4.
- Se ha activado `look="tiktok"` en los wrappers de anime y debates. El campo de respuesta contextual aparece debajo del comentario seleccionado; no muestra chip de destinatario y envía `replyToUserId` para que el servidor anteponga `@usuario`. Responder a una respuesta propia no genera una auto-mención.
- El compositor de respuesta usa la píldora con @, emoji, enviar y cancelar. En el modo TikTok el compositor raíz queda sticky abajo, como indica la VERSIÓN 4.
- El componente mantiene `hideTitle` y `onCountChange`; el contador solo se notifica en estado ready. En debates, el panel oculto usa `hidden` y no se desmonta.
- Los corazones y contadores están conectados en fichas al emoji ❤️ de `anime_comment_reactions`. El GET devuelve `likeCount` y `liked`; el POST de reacciones devuelve el contador actualizado. En debates no se muestran likes todavía.
- `rest-adapter.ts` conserva `likeCount` y `liked` del contrato del servidor. Este ajuste era necesario porque la versión previa del adaptador descartaba esos campos.
- Los endpoints de anime y debates normalizan cualquier profundidad a la raíz tanto al escribir como al leer. La validación de `replyToUserId` recorre los ancestros para comprobar que el usuario pertenece al mismo hilo. Las menciones se resuelven por lote, con máximo cinco; longitud por puntos de código y antispam de 10 comentarios/minuto.
- Se han eliminado `src/components/community/CommentThread.tsx` y `src/components/anime/AnimeComments.tsx` después de comprobar localmente que no tenían imports. El grep local posterior no encontró imports del componente provisional.
- Las recomendaciones de debates siguen dependiendo de `community_debates.anime_id`; la pestaña «Podría interesarte» solo aparece cuando hay resultados.
- Emojis: los wrappers siguen usando los JSON locales `/emoji-data/{lang}/data.json`; no se ha añadido una dependencia de CDN.
- No se ha ejecutado SQL ni se han modificado middleware, auth, `.env.local` o Production.

## Verificación (2026-12-06)

- Vercel Preview: READY, rama `feature/comment-thread-unification`, commit `fcf3446b8e4ce1daf81b6d6854784c5be6e0e73a`.
- Preview: https://bakazz-iddcki3tr-rene-webs1.vercel.app
- Build local `pnpm build`: completado correctamente en Node 24.22.3 / pnpm 11.28.12. Build de Vercel: READY.
- Grep local: no quedan imports del provisional ni de `AnimeComments.tsx`; ambos archivos están eliminados. Las únicas referencias de `AnimeComments` son el nuevo wrapper `AnimeCommentsIsland`. El grep de secuencias literales `\\n` en los archivos modificados no devolvió resultados.
- Se comprobaron rutas reales con Chromium a viewport 390 px: `/anime/20/` (un comentario real) y `/community/debates/c85cf28c-3239-4123-9aab-e32ff476e3eb/` (hilos reales con respuestas). En ambas `document.documentElement.scrollWidth === window.innerWidth === 390`.
- Las capturas fueron realizadas en estado visitante: el compositor de escritura muestra «Iniciar sesión». No se dispone de una sesión autenticada en este navegador de pruebas; por tanto, el envío, el compositor de respuesta, el teclado móvil y la persistencia de menciones después de recargar aún requieren validación con una cuenta iniciada.
- Suite completa `pnpm test`: 64/68 pruebas pasan; 4 fallan en dos suites ajenas a comentarios: `src/lib/api/poster-fallback.test.ts` (1) y `src/lib/gamification/ranks.test.ts` (3). No se modificaron esas áreas.
- Se ejecutaron además seis suites independientes sin esos dos grupos: 46/46 pruebas pasan. No se encontró una suite dedicada de comentarios en el árbol `src/**/*.test.ts` actual.
- No fusionar a rama estable hasta probar en Preview con sesión autenticada: respuesta a respuestas de varias profundidades, @ automático, menciones tras recarga y likes en fichas.
- Las migraciones y sus rollbacks continúan preparados, revisables y sin ejecutar.
