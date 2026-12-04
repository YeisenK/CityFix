-- Preserve substring / case-insensitive search semantics while indexing ILIKE.
-- Requires pg_trgm on the PostgreSQL server and CREATE privilege for its trusted extension.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX "Report_title_trgm_idx" ON "Report" USING GIN ("title" gin_trgm_ops);
CREATE INDEX "Report_description_trgm_idx" ON "Report" USING GIN ("description" gin_trgm_ops);
CREATE INDEX "Report_status_createdAt_idx" ON "Report" ("status", "createdAt" DESC);
