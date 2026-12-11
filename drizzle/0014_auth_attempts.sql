CREATE TABLE "auth_attempts" (
	"id" text PRIMARY KEY NOT NULL,
	"action" text NOT NULL,
	"key" text NOT NULL,
	"attempted_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "auth_attempts_action_key_attempted_at_index" ON "auth_attempts" USING btree ("action","key","attempted_at");