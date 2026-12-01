import type { WorkDetails } from "~~/utils/copyrightDetails";

type CoreDetails = Omit<WorkDetails, "releaseUrls">;
type ReleaseLinks = { releaseUrls?: string[] | null; experienceUrl?: string };
export type StoredWorkDetails = CoreDetails & ReleaseLinks;

export function editableWorkDetails<T extends Record<keyof CoreDetails, unknown> & ReleaseLinks>(
  details: T,
): Pick<T, keyof CoreDetails> & { releaseUrls: string[] } {
  return {
    category: details.category,
    language: details.language,
    creationDate: details.creationDate,
    publicationDate: details.publicationDate,
    parties: details.parties,
    basis: details.basis,
    certificate: details.certificate,
    releaseUrls: details.releaseUrls ?? (details.experienceUrl ? [details.experienceUrl] : []),
  };
}
