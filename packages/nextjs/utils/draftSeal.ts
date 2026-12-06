import {
  BlockNotFoundError,
  TransactionNotFoundError,
  TransactionReceiptNotFoundError,
  concatHex,
  encodeAbiParameters,
  sha256,
  stringToHex,
} from "viem";
import type { PublicClient } from "viem";
import { z } from "zod";
import { addressSchema, hashSchema } from "~~/utils/copyrightDetails";

export const draftOpeningSchema = z.strictObject({
  version: z.literal(1),
  chainId: z.number().int().positive(),
  wallet: addressSchema,
  fileHash: hashSchema,
  salt: hashSchema,
});
export const draftProofSchema = draftOpeningSchema.extend({ transactionHash: hashSchema });
export type DraftOpening = z.infer<typeof draftOpeningSchema>;
export type DraftProof = z.infer<typeof draftProofSchema>;
export type SealBlock = { hash: string; number: string; timestamp: string };

export function sealInput(opening: DraftOpening) {
  const commitment = sha256(
    encodeAbiParameters(
      [{ type: "uint256" }, { type: "address" }, { type: "bytes32" }, { type: "bytes32" }],
      [BigInt(opening.chainId), opening.wallet, opening.fileHash, opening.salt],
    ),
  );
  return concatHex([stringToHex("BQS-SEAL-V1:"), commitment]);
}

export function matchesSeal(
  proof: DraftProof,
  tx: { hash: string; from: string; to: string | null; input: string; value: bigint },
) {
  return (
    tx.hash.toLowerCase() === proof.transactionHash &&
    tx.from.toLowerCase() === proof.wallet &&
    tx.to?.toLowerCase() === proof.wallet &&
    tx.value === 0n &&
    tx.input.toLowerCase() === sealInput(proof)
  );
}

export class DraftSealError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function readDraftSeal(
  proof: DraftProof,
  client: Pick<PublicClient, "getChainId" | "getTransaction" | "getTransactionReceipt" | "getBlock">,
  chainId: number,
) {
  if (proof.chainId !== chainId) throw new DraftSealError(400, "Mã mở niêm phong thuộc mạng khác.");
  if ((await client.getChainId()) !== chainId) throw new DraftSealError(503, "RPC không khớp mạng ứng dụng.");
  const [tx, receipt] = await Promise.all([
    client.getTransaction({ hash: proof.transactionHash }),
    client.getTransactionReceipt({ hash: proof.transactionHash }),
  ]).catch(error => {
    if (error instanceof TransactionNotFoundError || error instanceof TransactionReceiptNotFoundError)
      throw new DraftSealError(404, "Chưa tìm thấy giao dịch niêm phong đã xác nhận.");
    throw error;
  });
  if (receipt.status !== "success" || tx.blockHash !== receipt.blockHash || !matchesSeal(proof, tx))
    throw new DraftSealError(409, "Mã mở không khớp với giao dịch niêm phong.");
  const block = await client.getBlock({ blockNumber: receipt.blockNumber }).catch(error => {
    if (error instanceof BlockNotFoundError) return null;
    throw error;
  });
  if (!block || block.hash !== receipt.blockHash) throw new DraftSealError(409, "Block niêm phong đã thay đổi.");
  return {
    hash: block.hash,
    number: receipt.blockNumber.toString(),
    timestamp: block.timestamp.toString(),
    transactionIndex: receipt.transactionIndex,
  };
}
