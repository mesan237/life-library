CREATE TABLE "captures" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"text" text,
	"url" text,
	"note" text,
	"transcript" text,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "captures_userId_idempotencyKey_unique" UNIQUE("user_id","idempotency_key"),
	CONSTRAINT "captures_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "captures_kind_check" CHECK ("captures"."kind" in ('text', 'url')),
	CONSTRAINT "captures_input_check" CHECK (("captures"."kind" = 'text' and "captures"."text" is not null) or ("captures"."kind" = 'url' and "captures"."url" is not null))
);
--> statement-breakpoint
CREATE TABLE "discoveries" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"capture_id" text NOT NULL,
	"ai_text" text,
	"review_status" text DEFAULT 'unreviewed' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "discoveries_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "discoveries_review_status_check" CHECK ("discoveries"."review_status" in ('unreviewed', 'kept', 'archived'))
);
--> statement-breakpoint
CREATE TABLE "notes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"discovery_id" text NOT NULL,
	"text" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "captures" ADD CONSTRAINT "captures_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discoveries" ADD CONSTRAINT "discoveries_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discoveries" ADD CONSTRAINT "discoveries_capture_id_user_id_captures_id_user_id_fk" FOREIGN KEY ("capture_id","user_id") REFERENCES "public"."captures"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notes" ADD CONSTRAINT "notes_discovery_id_user_id_discoveries_id_user_id_fk" FOREIGN KEY ("discovery_id","user_id") REFERENCES "public"."discoveries"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discoveries_user_id_created_at_id_index" ON "discoveries" USING btree ("user_id","created_at","id");--> statement-breakpoint
CREATE INDEX "notes_discovery_id_index" ON "notes" USING btree ("discovery_id");