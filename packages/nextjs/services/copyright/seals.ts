import { chainId, client } from "~~/services/copyright/chain";
import { ApiError } from "~~/services/copyright/http";
import { DraftSealError, readDraftSeal } from "~~/utils/draftSeal";
import type { DraftProof } from "~~/utils/draftSeal";

export async function verifyDraftSeal(proof: DraftProof) {
  return readDraftSeal(proof, client, chainId).catch(error => {
    if (error instanceof DraftSealError) throw new ApiError(error.status, error.message);
    throw error;
  });
}
