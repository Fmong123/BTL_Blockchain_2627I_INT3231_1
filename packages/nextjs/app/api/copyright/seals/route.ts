import { and, eq } from "drizzle-orm";
import { database } from "~~/db/client";
import { workDraftSeals } from "~~/db/schema";
import { requireWallet } from "~~/services/copyright/auth";
import {
  checkCurrentRegistrations,
  currentRegistryScope,
  workForCollaboration,
} from "~~/services/copyright/collaboration";
import { ApiError, endpoint, jsonBody } from "~~/services/copyright/http";
import { verifyDraftSeal } from "~~/services/copyright/seals";
import { hashSchema } from "~~/utils/copyrightDetails";
import { draftProofSchema } from "~~/utils/draftSeal";

export const GET = endpoint(async request => {
  const fileHash = hashSchema.parse(new URL(request.url).searchParams.get("hash"));
  const rows = await database()
    .select()
    .from(workDraftSeals)
    .where(and(currentRegistryScope(workDraftSeals), eq(workDraftSeals.fileHash, fileHash)));
  const check = checkCurrentRegistrations();
  for (const row of rows) {
    if ((await check(row)) !== row.wallet) continue;
    const proof = draftProofSchema.parse({
      version: 1,
      chainId: row.chainId,
      wallet: row.wallet,
      fileHash,
      salt: row.salt,
      transactionHash: row.transactionHash,
    });
    try {
      const block = await verifyDraftSeal(proof);
      if (block.hash === row.sealBlockHash) return { seal: { proof, block } };
    } catch (error) {
      if (!(error instanceof ApiError) || (error.status !== 404 && error.status !== 409)) throw error;
    }
  }
  return { seal: null };
});

export const PUT = endpoint(async request => {
  const wallet = await requireWallet(request);
  const proof = await jsonBody(request, draftProofSchema);
  if (proof.wallet !== wallet) throw new ApiError(403, "Chỉ ví đã niêm phong mới được công khai mã mở.");
  const [work, block] = await Promise.all([workForCollaboration(proof.fileHash, wallet), verifyDraftSeal(proof)]);
  const sealHeight = BigInt(block.number);
  if (
    sealHeight > work.blockNumber ||
    (sealHeight === work.blockNumber && block.transactionIndex >= work.transactionIndex)
  )
    throw new ApiError(409, "Giao dịch niêm phong phải có trước giao dịch đăng ký tệp.");
  const [inserted] = await database()
    .insert(workDraftSeals)
    .values({
      chainId: work.chainId,
      contract: work.contract,
      fileHash: work.fileHash,
      blockHash: work.blockHash,
      wallet,
      salt: proof.salt,
      transactionHash: proof.transactionHash,
      sealBlockHash: block.hash,
    })
    .onConflictDoNothing()
    .returning({ fileHash: workDraftSeals.fileHash });
  if (!inserted) {
    const [existing] = await database()
      .select()
      .from(workDraftSeals)
      .where(
        and(
          currentRegistryScope(workDraftSeals),
          eq(workDraftSeals.fileHash, work.fileHash),
          eq(workDraftSeals.blockHash, work.blockHash),
        ),
      );
    if (
      !existing ||
      existing.transactionHash !== proof.transactionHash ||
      existing.salt !== proof.salt ||
      existing.sealBlockHash !== block.hash
    ) {
      throw new ApiError(409, "Phiên bản này đã công khai một mã mở niêm phong khác.");
    }
  }
  return { fileHash: work.fileHash };
});
