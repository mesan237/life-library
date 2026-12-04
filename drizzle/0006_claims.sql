CREATE TABLE "claims" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"discovery_id" text NOT NULL,
	"position" integer NOT NULL,
	"text" text NOT NULL,
	"risk_level" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "claims_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "claims_discoveryId_position_unique" UNIQUE("discovery_id","position"),
	CONSTRAINT "claims_risk_level_check" CHECK ("claims"."risk_level" in ('low', 'elevated', 'high'))
);
--> statement-breakpoint
ALTER TABLE "processing_steps" DROP CONSTRAINT "processing_steps_kind_check";--> statement-breakpoint
ALTER TABLE "discoveries" ADD COLUMN "language" text;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "claims" ADD CONSTRAINT "claims_discovery_id_user_id_discoveries_id_user_id_fk" FOREIGN KEY ("discovery_id","user_id") REFERENCES "public"."discoveries"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discoveries" ADD CONSTRAINT "discoveries_language_check" CHECK ("discoveries"."language" is null or "discoveries"."language" in ('en', 'fr', 'other'));--> statement-breakpoint
ALTER TABLE "processing_steps" ADD CONSTRAINT "processing_steps_kind_check" CHECK ("processing_steps"."kind" in ('claims', 'summary'));--> statement-breakpoint
-- Hand-written: Discoveries captured before this migration get a pending Claims step, which the worker's sweep queues.
INSERT INTO "processing_steps" ("id", "user_id", "discovery_id", "kind", "status", "next_attempt_at", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "user_id", "id", 'claims', 'pending', now(), now(), now() FROM "discoveries";
