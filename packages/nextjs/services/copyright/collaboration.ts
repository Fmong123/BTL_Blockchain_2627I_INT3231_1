import { and, eq, sql } from "drizzle-orm";
import type { SQLWrapper } from "drizzle-orm";
import { copyrightAbi } from "~~/copyright.config";
import { database } from "~~/db/client";
import { chainId, client, registration, registrationLookup, registryAddress } from "~~/services/copyright/chain";
import { ApiError } from "~~/services/copyright/http";
import { type Address, hashSchema } from "~~/utils/copyrightDetails";
import { isWorkType } from "~~/utils/workFiles";

export async function workForCollaboration(fileHash: Address, wallet?: string) {
  const identity = await registration(fileHash);
  if (wallet && identity.registrant !== wallet) {
    throw new ApiError(403, "Chỉ ví đã đăng ký tệp mới được quản lý phiên bản và lời mời.");
  }
  const contract = registryAddress();
  const [[registrant, , title, , workType], canonical] = await Promise.all([
    client.readContract({ address: contract, abi: copyrightAbi, functionName: "works", args: [fileHash] }),
    client.getBlock({ blockNumber: identity.blockNumber }),
  ]);
  if (
    canonical.hash !== identity.blockHash ||
    registrant.toLowerCase() !== identity.registrant ||
    !isWorkType(workType)
  ) {
    throw new ApiError(409, "Bản ghi đã thay đổi. Hãy tải lại trang và thử lại.");
  }
  return { ...identity, chainId, contract, fileHash, title, workType };
}

export function checkCurrentRegistrations() {
  const lookup = registrationLookup();
  return (row: { fileHash: string; blockHash: string }) =>
    lookup({ fileHash: hashSchema.parse(row.fileHash), blockHash: hashSchema.parse(row.blockHash) });
}

type Transaction = Parameters<Parameters<ReturnType<typeof database>["transaction"]>[0]>[0];

export async function lockWorkCredits(tx: Transaction, fileHash: Address, blockHash: string) {
  const key = `work-credits:${chainId}:${registryAddress()}:${fileHash}:${blockHash}`;
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
}

export function currentRegistryScope(table: { chainId: SQLWrapper; contract: SQLWrapper }) {
  return and(eq(table.chainId, chainId), eq(table.contract, registryAddress()));
}
