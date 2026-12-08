ALTER TABLE "work_details" ADD COLUMN "ai_usage" text DEFAULT 'unspecified' NOT NULL;--> statement-breakpoint
ALTER TABLE "work_details" ADD COLUMN "ai_disclosure" text DEFAULT '' NOT NULL;--> statement-breakpoint
ALTER TABLE "work_details" ADD COLUMN "ai_training_policy" text DEFAULT 'unspecified' NOT NULL;--> statement-breakpoint
CREATE OR REPLACE FUNCTION "bqs_work_revision_payload"(record "work_details") RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object(
    'category', record.category, 'language', record.language,
    'creationDate', record.creation_date, 'publicationDate', record.publication_date,
    'parties', record.parties, 'basis', record.basis, 'certificate', record.certificate,
    'releaseUrls', COALESCE(
      record.release_urls,
      CASE WHEN record.experience_url = '' THEN '[]'::jsonb ELSE jsonb_build_array(record.experience_url) END
    ),
    'aiUsage', record.ai_usage,
    'aiDisclosure', record.ai_disclosure,
    'aiTrainingPolicy', record.ai_training_policy
  );
$$;
