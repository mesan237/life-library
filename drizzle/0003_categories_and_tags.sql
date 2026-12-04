CREATE TABLE "categories" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"is_uncategorized" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "categories_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "categories_name_check" CHECK (length("categories"."name") > 0)
);
--> statement-breakpoint
CREATE TABLE "discovery_tags" (
	"discovery_id" text NOT NULL,
	"tag_id" text NOT NULL,
	"user_id" text NOT NULL,
	CONSTRAINT "discovery_tags_discovery_id_tag_id_pk" PRIMARY KEY("discovery_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "tags_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "tags_userId_name_unique" UNIQUE("user_id","name"),
	CONSTRAINT "tags_name_check" CHECK (length("tags"."name") > 0)
);
--> statement-breakpoint
ALTER TABLE "discoveries" ADD COLUMN "category_id" text;--> statement-breakpoint
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_tags" ADD CONSTRAINT "discovery_tags_discovery_id_user_id_discoveries_id_user_id_fk" FOREIGN KEY ("discovery_id","user_id") REFERENCES "public"."discoveries"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "discovery_tags" ADD CONSTRAINT "discovery_tags_tag_id_user_id_tags_id_user_id_fk" FOREIGN KEY ("tag_id","user_id") REFERENCES "public"."tags"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "categories_user_id_lower_name_index" ON "categories" USING btree ("user_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "categories_one_uncategorized_index" ON "categories" USING btree ("user_id") WHERE "categories"."is_uncategorized";--> statement-breakpoint
CREATE INDEX "discovery_tags_tag_id_index" ON "discovery_tags" USING btree ("tag_id");--> statement-breakpoint
ALTER TABLE "discoveries" ADD CONSTRAINT "discoveries_category_id_user_id_categories_id_user_id_fk" FOREIGN KEY ("category_id","user_id") REFERENCES "public"."categories"("id","user_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "discoveries_category_id_index" ON "discoveries" USING btree ("category_id");--> statement-breakpoint
-- Hand-written: default Categories (UX spec §3.10). A trigger gives every new user
-- the defaults in the same transaction that creates the account.
CREATE FUNCTION "seed_default_categories"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
	INSERT INTO "categories" ("id", "user_id", "name", "is_uncategorized")
	SELECT gen_random_uuid()::text, NEW."id", "name", "name" = 'Uncategorized'
	FROM unnest(ARRAY['Sleep', 'Nutrition', 'Exercise', 'Mental health', 'Productivity', 'Relationships', 'Money', 'Learning', 'Uncategorized']) AS "defaults"("name");
	RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_seed_default_categories" AFTER INSERT ON "users" FOR EACH ROW EXECUTE FUNCTION "seed_default_categories"();--> statement-breakpoint
-- Accounts created before this migration get the defaults too, and their Discoveries go to Uncategorized.
INSERT INTO "categories" ("id", "user_id", "name", "is_uncategorized")
SELECT gen_random_uuid()::text, "users"."id", "defaults"."name", "defaults"."name" = 'Uncategorized'
FROM "users" CROSS JOIN unnest(ARRAY['Sleep', 'Nutrition', 'Exercise', 'Mental health', 'Productivity', 'Relationships', 'Money', 'Learning', 'Uncategorized']) AS "defaults"("name");--> statement-breakpoint
UPDATE "discoveries" SET "category_id" = "categories"."id"
FROM "categories"
WHERE "categories"."user_id" = "discoveries"."user_id" AND "categories"."is_uncategorized";--> statement-breakpoint
ALTER TABLE "discoveries" ALTER COLUMN "category_id" SET NOT NULL;