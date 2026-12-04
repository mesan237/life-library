CREATE TABLE "ai_usage" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"task" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer NOT NULL,
	"output_tokens" integer NOT NULL,
	"cost_usd" numeric(12, 8) NOT NULL,
	"outcome" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "processing_steps" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"discovery_id" text NOT NULL,
	"kind" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"retries" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"prompt_version" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "processing_steps_discoveryId_kind_unique" UNIQUE("discovery_id","kind"),
	CONSTRAINT "processing_steps_kind_check" CHECK ("processing_steps"."kind" in ('summary')),
	CONSTRAINT "processing_steps_status_check" CHECK ("processing_steps"."status" in ('pending', 'running', 'completed', 'failed', 'skipped'))
);
--> statement-breakpoint
ALTER TABLE "discoveries" ADD COLUMN "summary" text;--> statement-breakpoint
ALTER TABLE "ai_usage" ADD CONSTRAINT "ai_usage_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processing_steps" ADD CONSTRAINT "processing_steps_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "processing_steps" ADD CONSTRAINT "processing_steps_discovery_id_user_id_discoveries_id_user_id_fk" FOREIGN KEY ("discovery_id","user_id") REFERENCES "public"."discoveries"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ai_usage_user_id_created_at_index" ON "ai_usage" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "processing_steps_status_next_attempt_at_index" ON "processing_steps" USING btree ("status","next_attempt_at");--> statement-breakpoint
-- Hand-written: Discoveries captured before this migration get a pending Summary step, which the worker's sweep queues.
INSERT INTO "processing_steps" ("id", "user_id", "discovery_id", "kind", "status", "next_attempt_at", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "user_id", "id", 'summary', 'pending', now(), now(), now() FROM "discoveries";
