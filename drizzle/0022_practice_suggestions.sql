CREATE TABLE "practice_suggestion_sets" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"discovery_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"retries" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"prompt_version" text,
	"suggestions" jsonb,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "practice_suggestion_sets_discoveryId_unique" UNIQUE("discovery_id"),
	CONSTRAINT "practice_suggestion_sets_status_check" CHECK ("practice_suggestion_sets"."status" in ('pending', 'running', 'completed', 'failed', 'skipped')),
	CONSTRAINT "practice_suggestion_sets_count_check" CHECK ("practice_suggestion_sets"."suggestions" is null or jsonb_array_length("practice_suggestion_sets"."suggestions") <= 3)
);
--> statement-breakpoint
ALTER TABLE "practice_suggestion_sets" ADD CONSTRAINT "practice_suggestion_sets_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_suggestion_sets" ADD CONSTRAINT "practice_suggestion_sets_discovery_id_user_id_discoveries_id_user_id_fk" FOREIGN KEY ("discovery_id","user_id") REFERENCES "public"."discoveries"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practice_suggestion_sets_user_id_index" ON "practice_suggestion_sets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "practice_suggestion_sets_status_next_attempt_at_index" ON "practice_suggestion_sets" USING btree ("status","next_attempt_at");