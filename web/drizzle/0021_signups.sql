CREATE TABLE "signups" (
	"id" serial PRIMARY KEY NOT NULL,
	"event_id" integer,
	"group_id" text,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"phone" text,
	"people" integer DEFAULT 1 NOT NULL,
	"message" text,
	"consent_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "signup_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "signup_deadline" date;--> statement-breakpoint
ALTER TABLE "signups" ADD CONSTRAINT "signups_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "signups_event" ON "signups" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "signups_group" ON "signups" USING btree ("group_id");