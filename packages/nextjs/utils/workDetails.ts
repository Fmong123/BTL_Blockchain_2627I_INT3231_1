import type { AiTrainingPolicy, AiUsage, WorkDetails } from "~~/utils/copyrightDetails";

type CoreDetails = Omit<WorkDetails, "releaseUrls" | "aiUsage" | "aiDisclosure" | "aiTrainingPolicy">;
type OptionalDetails = {
  releaseUrls?: string[] | null;
  experienceUrl?: string;
  aiUsage?: AiUsage | string | null;
  aiDisclosure?: string | null;
  aiTrainingPolicy?: AiTrainingPolicy | string | null;
};
export type StoredWorkDetails = CoreDetails & OptionalDetails;

export function editableWorkDetails<T extends Record<keyof CoreDetails, unknown> & OptionalDetails>(
  details: T,
): Pick<T, keyof CoreDetails> & {
  releaseUrls: string[];
  aiUsage: AiUsage;
  aiDisclosure: string;
  aiTrainingPolicy: AiTrainingPolicy;
} {
  return {
    category: details.category,
    language: details.language,
    creationDate: details.creationDate,
    publicationDate: details.publicationDate,
    parties: details.parties,
    basis: details.basis,
    certificate: details.certificate,
    releaseUrls: details.releaseUrls ?? (details.experienceUrl ? [details.experienceUrl] : []),
    aiUsage: (details.aiUsage as AiUsage | null | undefined) ?? "unspecified",
    aiDisclosure: details.aiDisclosure ?? "",
    aiTrainingPolicy: (details.aiTrainingPolicy as AiTrainingPolicy | null | undefined) ?? "unspecified",
  };
}
