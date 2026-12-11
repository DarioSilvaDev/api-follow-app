-- P-5: búsqueda de usuarios con ILIKE '%q%' sobre email/first_name/last_name/alias.
-- pg_trgm es una extensión trusted: el owner de la base puede crearla sin
-- superuser. Un GIN multicolumna sirve cualquier subconjunto de columnas, así
-- que un único índice cubre el OR de search-users.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX "users_email_first_name_last_name_alias_idx"
  ON "users"
  USING GIN (
    "email" gin_trgm_ops,
    "first_name" gin_trgm_ops,
    "last_name" gin_trgm_ops,
    "alias" gin_trgm_ops
  );
