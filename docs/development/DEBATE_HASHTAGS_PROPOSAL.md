# Hashtags en debates — propuesta para una fase posterior

**Estado: diseño propuesto. No hay migración creada ni SQL ejecutado.**

## Objetivo

Permitir que los debates se relacionen por etiquetas compartidas (por ejemplo, `luffy` o `one-piece`) además de la relación opcional por anime. Esta función no forma parte de la integración actual de comentarios.

## Esquema propuesto

### `community_tags`

- `id`: UUID, clave primaria.
- `slug`: texto único normalizado en minúsculas (por ejemplo, `one-piece`).
- `label`: texto visible (por ejemplo, `One Piece`).
- `created_by`: UUID nullable, referencia a `profiles.id`.
- `created_at`: timestamptz.

### `community_debate_tags`

- `debate_id`: UUID, FK a `community_debates.id`, con borrado en cascada.
- `tag_id`: UUID, FK a `community_tags.id`, con borrado en cascada.
- `created_at`: timestamptz.
- Clave primaria compuesta `(debate_id, tag_id)`.
- Índice por `tag_id, debate_id` para recuperar debates relacionados.

RLS debe permitir leer las etiquetas asociadas a debates publicados y permitir escrituras solo al autor del debate durante su creación o edición. La política final debe revisarse con el esquema y los permisos vigentes antes de preparar SQL.

## Creación y validación

1. El formulario de debate incorporará un campo de etiquetas con chips y sugerencias de etiquetas existentes.
2. La API normalizará cada etiqueta a un slug estable: minúsculas, espacios convertidos en guiones y caracteres no admitidos eliminados.
3. Límite propuesto: 5 etiquetas por debate; cada slug tendrá entre 2 y 32 caracteres.
4. La API reutilizará etiquetas existentes y creará las nuevas cuando corresponda. La operación de alta del debate y sus relaciones deberá ser atómica; la implementación deberá usar una función transaccional revisada, no una secuencia parcial de peticiones REST.
5. No se aceptarán etiquetas duplicadas después de normalizar.

## Regla de recomendación propuesta

- Excluir siempre el debate actual.
- Incluir únicamente debates publicados y con autor público.
- Puntuar primero por número de etiquetas compartidas (descendente).
- Desempatar por actividad reciente: última respuesta visible; si no hay respuestas, fecha de actualización/publicación del debate.
- Devolver un máximo de 6 resultados.
- Como criterio secundario opcional, priorizar el mismo `anime_id` cuando exista, sin sustituir la coincidencia de etiquetas.

## Fuera de alcance de la integración actual

- No se crea ninguna tabla.
- No se modifica el formulario ni el endpoint para hashtags.
- No se ejecuta SQL ni se prepara una migración ejecutable en esta fase.
