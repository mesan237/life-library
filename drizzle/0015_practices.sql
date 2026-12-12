-- Hand-edited: the Discovery link clears only discovery_id (Postgres 15+), never user_id.
CREATE TABLE "practice_schedules" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"practice_id" text NOT NULL,
	"weekdays" integer[] NOT NULL,
	"valid_from" date NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "practice_schedules_practiceId_validFrom_unique" UNIQUE("practice_id","valid_from"),
	CONSTRAINT "practice_schedules_weekdays_check" CHECK (cardinality("practice_schedules"."weekdays") between 1 and 7 and "practice_schedules"."weekdays" <@ array[1, 2, 3, 4, 5, 6, 7])
);
--> statement-breakpoint
CREATE TABLE "practices" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"discovery_id" text,
	"made_from_discovery" boolean DEFAULT false NOT NULL,
	"kind" text NOT NULL,
	"title" text NOT NULL,
	"why" text,
	"state" text DEFAULT 'queued' NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "practices_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "practices_kind_check" CHECK ("practices"."kind" in ('habit', 'action')),
	CONSTRAINT "practices_state_check" CHECK (("practices"."kind" = 'habit' and "practices"."state" in ('queued', 'experimenting', 'established', 'inactive'))
        or ("practices"."kind" = 'action' and "practices"."state" in ('queued', 'open', 'done'))),
	CONSTRAINT "practices_title_check" CHECK (length("practices"."title") between 1 and 120),
	CONSTRAINT "practices_why_check" CHECK ("practices"."why" is null or length("practices"."why") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "practice_schedules" ADD CONSTRAINT "practice_schedules_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practice_schedules" ADD CONSTRAINT "practice_schedules_practice_id_user_id_practices_id_user_id_fk" FOREIGN KEY ("practice_id","user_id") REFERENCES "public"."practices"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_discovery_id_user_id_discoveries_id_user_id_fk" FOREIGN KEY ("discovery_id","user_id") REFERENCES "public"."discoveries"("id","user_id") ON DELETE SET NULL ("discovery_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practices_user_id_state_created_at_index" ON "practices" USING btree ("user_id","state","created_at");--> statement-breakpoint
CREATE INDEX "practices_discovery_id_index" ON "practices" USING btree ("discovery_id");