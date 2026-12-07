ALTER TABLE "processing_steps" DROP CONSTRAINT "processing_steps_kind_check";--> statement-breakpoint
ALTER TABLE "discoveries" ADD COLUMN "category_chosen_by_user" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "processing_steps" ADD CONSTRAINT "processing_steps_kind_check" CHECK ("processing_steps"."kind" in ('claims', 'categorization', 'summary'));--> statement-breakpoint
-- Hand-written: Discoveries captured before this migration get a pending categorization step, which the worker's sweep queues.
INSERT INTO "processing_steps" ("id", "user_id", "discovery_id", "kind", "status", "next_attempt_at", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "user_id", "id", 'categorization', 'pending', now(), now(), now() FROM "discoveries";
