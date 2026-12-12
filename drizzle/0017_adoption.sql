CREATE TABLE "experiments" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"practice_id" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"outcome" text,
	"review_note" text,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "experiments_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "experiments_length_check" CHECK ("experiments"."end_date" - "experiments"."start_date" between 6 and 59),
	CONSTRAINT "experiments_outcome_check" CHECK ("experiments"."outcome" is null or "experiments"."outcome" in ('integrated', 'adjusted', 'dropped')),
	CONSTRAINT "experiments_reviewed_check" CHECK (("experiments"."outcome" is null) = ("experiments"."reviewed_at" is null)),
	CONSTRAINT "experiments_review_note_check" CHECK ("experiments"."review_note" is null or length("experiments"."review_note") <= 1000)
);
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "time_zone_chosen" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "experiment_limit" integer DEFAULT 3 NOT NULL;--> statement-breakpoint
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "experiments" ADD CONSTRAINT "experiments_practice_id_user_id_practices_id_user_id_fk" FOREIGN KEY ("practice_id","user_id") REFERENCES "public"."practices"("id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "experiments_one_open_per_practice_index" ON "experiments" USING btree ("practice_id") WHERE "experiments"."reviewed_at" is null;--> statement-breakpoint
CREATE INDEX "experiments_user_id_reviewed_at_index" ON "experiments" USING btree ("user_id","reviewed_at");--> statement-breakpoint
ALTER TABLE "users" ADD CONSTRAINT "users_experiment_limit_check" CHECK ("users"."experiment_limit" between 1 and 10);