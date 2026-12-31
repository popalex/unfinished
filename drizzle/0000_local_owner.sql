CREATE TYPE "public"."theme" AS ENUM('system', 'light', 'dark');--> statement-breakpoint
CREATE TABLE "owners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"local_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"theme" "theme" DEFAULT 'system' NOT NULL,
	CONSTRAINT "owners_local_key_unique" UNIQUE("local_key")
);
