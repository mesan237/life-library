CREATE TABLE "sources" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"url" text,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "sources_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "sources_kind_check" CHECK ("sources"."kind" in ('person', 'book', 'url', 'other')),
	CONSTRAINT "sources_name_check" CHECK (length("sources"."name") > 0),
	CONSTRAINT "sources_url_check" CHECK ("sources"."kind" <> 'url' or "sources"."url" is not null)
);
--> statement-breakpoint
ALTER TABLE "discoveries" ADD COLUMN "source_id" text;--> statement-breakpoint
ALTER TABLE "sources" ADD CONSTRAINT "sources_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sources_user_id_lower_name_index" ON "sources" USING btree ("user_id",lower("name"));--> statement-breakpoint
ALTER TABLE "discoveries" ADD CONSTRAINT "discoveries_source_id_user_id_sources_id_user_id_fk" FOREIGN KEY ("source_id","user_id") REFERENCES "public"."sources"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discoveries_source_id_created_at_index" ON "discoveries" USING btree ("source_id","created_at");