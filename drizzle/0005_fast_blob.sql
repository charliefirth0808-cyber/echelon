CREATE TYPE "public"."expense_category" AS ENUM('ad_spend', 'apps_software', 'shipping_supplies', 'samples', 'contractors', 'transaction_fees', 'other');--> statement-breakpoint
CREATE TYPE "public"."expense_repeat" AS ENUM('none', 'monthly');--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"store_id" uuid,
	"category" "expense_category" NOT NULL,
	"vendor" text,
	"note" text,
	"amount_cents" integer NOT NULL,
	"spent_on" text NOT NULL,
	"repeat" "expense_repeat" DEFAULT 'none' NOT NULL,
	"ends_on" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_store_id_stores_id_fk" FOREIGN KEY ("store_id") REFERENCES "public"."stores"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "expenses_user_idx" ON "expenses" USING btree ("user_id","spent_on");