ALTER TABLE "work_details" ADD COLUMN "release_urls" jsonb;
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "bqs_work_revision_payload"(record "work_details") RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object(
    'category', record.category, 'language', record.language,
    'creationDate', record.creation_date, 'publicationDate', record.publication_date,
    'parties', record.parties, 'basis', record.basis, 'certificate', record.certificate,
    'releaseUrls', COALESCE(
      record.release_urls,
      CASE WHEN record.experience_url = '' THEN '[]'::jsonb ELSE jsonb_build_array(record.experience_url) END
    )
  );
$$;
