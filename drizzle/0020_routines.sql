CREATE TABLE "routines" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"position" integer NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "routines_id_userId_unique" UNIQUE("id","user_id"),
	CONSTRAINT "routines_name_check" CHECK (length("routines"."name") between 1 and 60)
);
--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "routine_id" text;--> statement-breakpoint
ALTER TABLE "practices" ADD COLUMN "routine_position" integer;--> statement-breakpoint
ALTER TABLE "routines" ADD CONSTRAINT "routines_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "routines_user_id_position_index" ON "routines" USING btree ("user_id","position");--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_routine_id_user_id_routines_id_user_id_fk" FOREIGN KEY ("routine_id","user_id") REFERENCES "public"."routines"("id","user_id") ON DELETE SET NULL ("routine_id") ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "practices_routine_id_routine_position_index" ON "practices" USING btree ("routine_id","routine_position");--> statement-breakpoint
ALTER TABLE "practices" ADD CONSTRAINT "practices_routine_check" CHECK ("practices"."routine_id" is null or "practices"."kind" = 'habit');