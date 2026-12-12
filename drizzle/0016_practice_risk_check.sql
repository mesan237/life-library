ALTER TABLE "practices" ADD COLUMN "risk_check_status" text DEFAULT 'pending' NOT NULL;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "risk_check_reason" text;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "risk_check_level" text;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "risk_check_retries" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "risk_check_next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "risk_check_prompt_version" text;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "risk_check_updated_at" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
CREATE INDEX "practices_risk_check_status_risk_check_next_attempt_at_index" ON "practices" USING btree ("risk_check_status","risk_check_next_attempt_at");--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_risk_check_status_check" CHECK ("practices"."risk_check_status" in ('pending', 'running', 'completed', 'failed', 'skipped'));--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_risk_check_level_check" CHECK ("practices"."risk_check_level" is null or "practices"."risk_check_level" in ('low', 'elevated', 'high'));