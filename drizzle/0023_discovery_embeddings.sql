-- pgvector (P54). Fly Managed Postgres lists it as supported; PGlite loads it from @electric-sql/pglite-pgvector.
CREATE EXTENSION IF NOT EXISTS vector;--> statement-breakpoint
CREATE TABLE "discovery_embeddings" (
	"discovery_id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"embedding" vector(384) NOT NULL,
	"text_hash" text NOT NULL,
	"model" text NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "discovery_embeddings" ADD CONSTRAINT "discovery_embeddings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_embeddings" ADD CONSTRAINT "discovery_embeddings_discovery_id_user_id_discoveries_id_user_id_fk" FOREIGN KEY ("discovery_id","user_id") REFERENCES "public"."discoveries"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discovery_embeddings_user_id_index" ON "discovery_embeddings" USING btree ("user_id");