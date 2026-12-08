import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Registration, WorkDetails } from "~~/utils/copyrightDetails";
import type { StoredWorkDetails } from "~~/utils/workDetails";

export const registrationDrafts = pgTable(
  "registration_drafts",
  {
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    wallet: text().notNull(),
    fileHash: text("file_hash").notNull(),
    preparationId: text("preparation_id").notNull().default("legacy"),
    payload: jsonb().$type<Registration>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [
    primaryKey({
      name: "registration_drafts_pkey",
      columns: [table.chainId, table.contract, table.wallet, table.fileHash, table.preparationId],
    }),
  ],
);

export const challenges = pgTable("siwe_challenges", {
  nonce: text().primaryKey(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const profiles = pgTable("wallet_profiles", {
  wallet: text().primaryKey(),
  kind: text({ enum: ["person", "organization"] }).notNull(),
  name: text().notNull(),
  role: text().notNull(),
  organizationCode: text("organization_code").notNull(),
  website: text().notNull(),
  authority: text().notNull(),
  isPublic: boolean("is_public").notNull(),
});

export const workDetails = pgTable(
  "work_details",
  {
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    fileHash: text("file_hash").notNull(),
    blockHash: text("block_hash").notNull(),
    registrant: text().notNull(),
    category: text().notNull(),
    language: text().notNull(),
    creationDate: text("creation_date").notNull(),
    publicationDate: text("publication_date").notNull(),
    parties: jsonb().$type<{ name: string; role: string }[]>().notNull(),
    basis: text().notNull(),
    certificate: text().notNull(),
    experienceUrl: text("experience_url").notNull(),
    releaseUrls: jsonb("release_urls").$type<WorkDetails["releaseUrls"]>(),
    aiUsage: text("ai_usage").notNull().default("unspecified"),
    aiDisclosure: text("ai_disclosure").notNull().default(""),
    aiTrainingPolicy: text("ai_training_policy").notNull().default("unspecified"),
  },
  table => [primaryKey({ columns: [table.chainId, table.contract, table.fileHash] })],
);

export const licenseTerms = pgTable(
  "license_terms",
  {
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    grantHash: text("grant_hash").notNull(),
    blockHash: text("block_hash").notNull(),
    licenseId: text("license_id").notNull(),
    fileHash: text("file_hash").notNull(),
    licensor: text().notNull(),
    licensee: text().notNull(),
    expiresAt: text("expires_at").notNull(),
    version: integer().notNull(),
    content: text().notNull(),
    termsHash: text("terms_hash").notNull(),
    acceptedAt: timestamp("accepted_at", { withTimezone: true }),
    signature: text(),
    signedMessage: text("signed_message"),
  },
  table => [
    primaryKey({ columns: [table.chainId, table.contract, table.grantHash, table.blockHash, table.licenseId] }),
  ],
);

export const workRevisions = pgTable(
  "work_revisions",
  {
    id: serial().primaryKey(),
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    fileHash: text("file_hash").notNull(),
    blockHash: text("block_hash").notNull(),
    editor: text().notNull(),
    changedAt: timestamp("changed_at", { withTimezone: true }),
    details: jsonb().$type<StoredWorkDetails>().notNull(),
  },
  table => [
    index("work_revisions_lookup").on(table.chainId, table.contract, table.fileHash, table.blockHash, table.id),
  ],
);

export const workGroups = pgTable("work_groups", {
  id: uuid().defaultRandom().primaryKey(),
  chainId: integer("chain_id").notNull(),
  contract: text().notNull(),
  owner: text().notNull(),
  title: text().notNull(),
});

export const workGroupVersions = pgTable(
  "work_group_versions",
  {
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    fileHash: text("file_hash").notNull(),
    blockHash: text("block_hash").notNull(),
    groupId: uuid("group_id")
      .notNull()
      .references(() => workGroups.id, { onDelete: "cascade" }),
    title: text().notNull(),
    workType: integer("work_type").notNull(),
    addedAt: timestamp("added_at", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [
    primaryKey({ columns: [table.chainId, table.contract, table.fileHash, table.blockHash] }),
    index("work_group_versions_group").on(table.groupId, table.addedAt),
  ],
);

export const workCredits = pgTable(
  "work_credits",
  {
    id: uuid().primaryKey(),
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    fileHash: text("file_hash").notNull(),
    blockHash: text("block_hash").notNull(),
    inviter: text().notNull(),
    recipient: text().notNull(),
    name: text().notNull(),
    role: text().notNull(),
    message: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    signature: text(),
  },
  table => [
    uniqueIndex("work_credits_role").on(
      table.chainId,
      table.contract,
      table.fileHash,
      table.blockHash,
      table.recipient,
      table.role,
    ),
    index("work_credits_inbox").on(table.chainId, table.contract, table.recipient, table.createdAt),
  ],
);

export const workDraftSeals = pgTable(
  "work_draft_seals",
  {
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    fileHash: text("file_hash").notNull(),
    blockHash: text("block_hash").notNull(),
    wallet: text().notNull(),
    salt: text().notNull(),
    transactionHash: text("transaction_hash").notNull(),
    sealBlockHash: text("seal_block_hash").notNull(),
  },
  table => [primaryKey({ columns: [table.chainId, table.contract, table.fileHash, table.blockHash] })],
);

export const workOrigins = pgTable(
  "work_origins",
  {
    id: uuid().defaultRandom().primaryKey(),
    chainId: integer("chain_id").notNull(),
    contract: text().notNull(),
    sourceHash: text("source_hash").notNull(),
    sourceBlock: text("source_block").notNull(),
    sourceWallet: text("source_wallet").notNull(),
    sourceTitle: text("source_title").notNull(),
    targetHash: text("target_hash").notNull(),
    targetBlock: text("target_block").notNull(),
    targetWallet: text("target_wallet").notNull(),
    targetTitle: text("target_title").notNull(),
    kind: text().notNull(),
    message: text().notNull(),
    proposalSignature: text("proposal_signature").notNull(),
    approvalSignature: text("approval_signature"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  table => [
    uniqueIndex("work_origins_pair").on(
      table.chainId,
      table.contract,
      table.targetHash,
      table.targetBlock,
      table.sourceHash,
      table.sourceBlock,
    ),
    index("work_origins_source").on(table.chainId, table.contract, table.sourceHash),
  ],
);
