CREATE TABLE "evaluations" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"claim_id" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"reason" text,
	"retries" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone NOT NULL,
	"verdict" text,
	"explanation" text,
	"queries" text[],
	"model" text,
	"prompt_version" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"completed_at" timestamp with time zone,
	CONSTRAINT "evaluations_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "evaluations_status_check" CHECK ("evaluations"."status" in ('pending', 'running', 'completed', 'failed', 'skipped')),
	CONSTRAINT "evaluations_verdict_check" CHECK ("evaluations"."verdict" is null or "evaluations"."verdict" in ('well_supported', 'some_support', 'mixed', 'not_supported', 'insufficient_evidence')),
	CONSTRAINT "evaluations_result_check" CHECK (("evaluations"."status" = 'completed') = ("evaluations"."verdict" is not null and "evaluations"."explanation" is not null))
);
--> statement-breakpoint
CREATE TABLE "evidence" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"evaluation_id" text NOT NULL,
	"position" integer NOT NULL,
	"provider" text NOT NULL,
	"provider_id" text NOT NULL,
	"title" text NOT NULL,
	"authors" text[] NOT NULL,
	"year" integer,
	"venue" text,
	"url" text NOT NULL,
	"excerpt" text NOT NULL,
	"stance" text,
	"retrieved_at" timestamp with time zone NOT NULL,
	CONSTRAINT "evidence_evaluationId_position_unique" UNIQUE("evaluation_id","position"),
	CONSTRAINT "evidence_stance_check" CHECK ("evidence"."stance" is null or "evidence"."stance" in ('supports', 'contradicts'))
);
--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evaluations" ADD CONSTRAINT "evaluations_claim_id_user_id_claims_id_user_id_fk" FOREIGN KEY ("claim_id","user_id") REFERENCES "public"."claims"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "evidence" ADD CONSTRAINT "evidence_evaluation_id_user_id_evaluations_id_user_id_fk" FOREIGN KEY ("evaluation_id","user_id") REFERENCES "public"."evaluations"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evaluations_claim_id_created_at_index" ON "evaluations" USING btree ("claim_id","created_at");--> statement-breakpoint
CREATE INDEX "evaluations_status_next_attempt_at_index" ON "evaluations" USING btree ("status","next_attempt_at");--> statement-breakpoint
-- Hand-written: Claims extracted before this migration get a pending Evaluation, which the worker's sweep queues.
INSERT INTO "evaluations" ("id", "user_id", "claim_id", "status", "next_attempt_at", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "user_id", "id", 'pending', now(), now(), now() FROM "claims";
