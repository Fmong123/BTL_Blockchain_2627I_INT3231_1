CREATE TABLE "work_draft_seals" (
	"chain_id" integer NOT NULL,
	"contract" text NOT NULL,
	"file_hash" text NOT NULL,
	"block_hash" text NOT NULL,
	"wallet" text NOT NULL,
	"salt" text NOT NULL,
	"transaction_hash" text NOT NULL,
	"seal_block_hash" text NOT NULL,
	CONSTRAINT "work_draft_seals_chain_id_contract_file_hash_block_hash_pk" PRIMARY KEY("chain_id","contract","file_hash","block_hash")
);
--> statement-breakpoint
CREATE TABLE "work_origins" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"chain_id" integer NOT NULL,
	"contract" text NOT NULL,
	"source_hash" text NOT NULL,
	"source_block" text NOT NULL,
	"source_wallet" text NOT NULL,
	"source_title" text NOT NULL,
	"target_hash" text NOT NULL,
	"target_block" text NOT NULL,
	"target_wallet" text NOT NULL,
	"target_title" text NOT NULL,
	"kind" text NOT NULL,
	"message" text NOT NULL,
	"proposal_signature" text NOT NULL,
	"approval_signature" text,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "work_origins_pair" ON "work_origins" USING btree ("chain_id","contract","target_hash","target_block","source_hash","source_block");--> statement-breakpoint
CREATE INDEX "work_origins_source" ON "work_origins" USING btree ("chain_id","contract","source_hash");