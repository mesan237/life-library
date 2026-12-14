CREATE TABLE "library_questions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"question" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"retries" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"prompt_version" text,
	"answer" text,
	"cited_ids" jsonb,
	"covered" boolean,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "library_questions_status_check" CHECK ("library_questions"."status" in ('pending', 'running', 'completed', 'failed', 'skipped')),
	CONSTRAINT "library_questions_question_check" CHECK (length("library_questions"."question") between 1 and 500),
	CONSTRAINT "library_questions_answer_check" CHECK ("library_questions"."answer" is null or length("library_questions"."answer") <= 2000)
);
--> statement-breakpoint
ALTER TABLE "library_questions" ADD CONSTRAINT "library_questions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "library_questions_user_id_created_at_index" ON "library_questions" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "library_questions_status_next_attempt_at_index" ON "library_questions" USING btree ("status","next_attempt_at");