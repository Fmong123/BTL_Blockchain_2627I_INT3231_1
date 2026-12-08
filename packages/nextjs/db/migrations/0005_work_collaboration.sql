CREATE TABLE "work_credits" (
	"id" uuid PRIMARY KEY NOT NULL,
	"chain_id" integer NOT NULL,
	"contract" text NOT NULL,
	"file_hash" text NOT NULL,
	"block_hash" text NOT NULL,
	"inviter" text NOT NULL,
	"recipient" text NOT NULL,
	"name" text NOT NULL,
	"role" text NOT NULL,
	"message" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone,
	"signature" text
);
--> statement-breakpoint
CREATE TABLE "work_group_versions" (
	"chain_id" integer NOT NULL,
	"contract" text NOT NULL,
	"file_hash" text NOT NULL,
	"block_hash" text NOT NULL,
	"group_id" uuid NOT NULL,
	"title" text NOT NULL,
	"work_type" integer NOT NULL,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "work_group_versions_chain_id_contract_file_hash_block_hash_pk" PRIMARY KEY("chain_id","contract","file_hash","block_hash")
);
--> statement-breakpoint
CREATE TABLE "work_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" integer NOT NULL,
	"contract" text NOT NULL,
	"owner" text NOT NULL,
	"title" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "work_group_versions" ADD CONSTRAINT "work_group_versions_group_id_work_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."work_groups"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "work_credits_role" ON "work_credits" USING btree ("chain_id","contract","file_hash","block_hash","recipient","role");--> statement-breakpoint
CREATE INDEX "work_credits_inbox" ON "work_credits" USING btree ("chain_id","contract","recipient","created_at");--> statement-breakpoint
CREATE INDEX "work_group_versions_group" ON "work_group_versions" USING btree ("group_id","added_at");