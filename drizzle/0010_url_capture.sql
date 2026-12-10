CREATE TABLE "extraction_runs" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"capture_id" text NOT NULL,
	"source_id" text NOT NULL,
	"kind" text DEFAULT 'first' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"retries" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"truncated" boolean DEFAULT false NOT NULL,
	"discovery_count" integer,
	"prompt_version" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "extraction_runs_status_check" CHECK ("extraction_runs"."status" in ('pending', 'running', 'completed', 'failed', 'skipped')),
	CONSTRAINT "extraction_runs_kind_check" CHECK ("extraction_runs"."kind" in ('first', 'find_more', 're_extract'))
);
--> statement-breakpoint
ALTER TABLE "captures" ADD COLUMN "source_id" text;--> statement-breakpoint
ALTER TABLE "sources" ADD COLUMN "normalized_url" text;--> statement-breakpoint
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_capture_id_user_id_captures_id_user_id_fk" FOREIGN KEY ("capture_id","user_id") REFERENCES "public"."captures"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "extraction_runs" ADD CONSTRAINT "extraction_runs_source_id_user_id_sources_id_user_id_fk" FOREIGN KEY ("source_id","user_id") REFERENCES "public"."sources"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "extraction_runs_source_id_created_at_index" ON "extraction_runs" USING btree ("source_id","created_at");--> statement-breakpoint
CREATE INDEX "extraction_runs_status_next_attempt_at_index" ON "extraction_runs" USING btree ("status","next_attempt_at");--> statement-breakpoint
ALTER TABLE "captures" ADD CONSTRAINT "captures_source_id_user_id_sources_id_user_id_fk" FOREIGN KEY ("source_id","user_id") REFERENCES "public"."sources"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "sources_user_id_normalized_url_index" ON "sources" USING btree ("user_id","normalized_url") WHERE "sources"."normalized_url" is not null;