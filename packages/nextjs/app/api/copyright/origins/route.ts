import { and, count, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { database } from "~~/db/client";
import { workGroupVersions, workOrigins } from "~~/db/schema";
import { requireWallet, signatureSchema } from "~~/services/copyright/auth";
import { client } from "~~/services/copyright/chain";
import {
  checkCurrentRegistrations,
  currentRegistryScope,
  workForCollaboration,
} from "~~/services/copyright/collaboration";
import { ApiError, appOrigin, endpoint, jsonBody } from "~~/services/copyright/http";
import { addressSchema, hashSchema } from "~~/utils/copyrightDetails";
import { type OriginProposal, originApproval, originMessage, originProposal, precedes } from "~~/utils/workOrigins";

const submit = originProposal.extend({ signature: signatureSchema });
const approve = z.strictObject({ id: z.uuid(), signature: signatureSchema });
const remove = z.strictObject({ id: z.uuid() });
const maxSources = 8;
const pageSize = 30;
const origins = workOrigins;
type SavedOrigin = typeof workOrigins.$inferSelect;

async function prepare(input: OriginProposal, wallet: string) {
  if (input.sourceHash === input.targetHash) throw new ApiError(400, "Chọn hai phiên bản khác nhau.");
  const [source, target] = await Promise.all([
    workForCollaboration(input.sourceHash),
    workForCollaboration(input.targetHash, wallet),
  ]);
  if (!precedes(source, target)) throw new ApiError(409, "Bản nguồn phải được ghi nhận trước bản phát triển.");
  const { chainId, contract } = target;
  const message = originMessage({ ...input, origin: appOrigin().origin, chainId, contract, source, target });
  return { source, target, chainId, contract, message };
}

async function current(row: SavedOrigin, check: ReturnType<typeof checkCurrentRegistrations>) {
  const [source, target] = await Promise.all([
    check({ fileHash: row.sourceHash, blockHash: row.sourceBlock }),
    check({ fileHash: row.targetHash, blockHash: row.targetBlock }),
  ]);
  return source === row.sourceWallet && target === row.targetWallet;
}

function renderOrigin(row: SavedOrigin, wallet?: string) {
  return {
    id: row.id,
    sourceHash: row.sourceHash,
    sourceTitle: row.sourceTitle,
    sourceWallet: row.sourceWallet,
    targetHash: row.targetHash,
    targetTitle: row.targetTitle,
    targetWallet: row.targetWallet,
    kind: row.kind,
    confirmedAt: row.confirmedAt,
    approvalMessage: !row.confirmedAt && wallet === row.sourceWallet ? originApproval(row.id, row.message) : undefined,
  };
}

export const GET = endpoint(async request => {
  const params = new URL(request.url).searchParams;
  const mine = params.get("mine") === "1";
  const wallet = mine ? await requireWallet(request) : undefined;
  const db = database();
  const group = params.get("group");
  const hash = params.has("hash") ? hashSchema.parse(params.get("hash")) : undefined;
  const page = z.coerce
    .number()
    .int()
    .min(0)
    .max(10000)
    .parse(params.get("page") ?? "0");
  const groupRows =
    group === null
      ? []
      : await db
          .select({ fileHash: workGroupVersions.fileHash, blockHash: workGroupVersions.blockHash })
          .from(workGroupVersions)
          .where(and(currentRegistryScope(workGroupVersions), eq(workGroupVersions.groupId, z.uuid().parse(group))));
  if ((group !== null && !groupRows.length) || (group === null && !hash && !mine))
    return { origins: [], hasMore: false };
  const related =
    group !== null
      ? or(
          ...groupRows.map(row =>
            or(
              and(eq(origins.sourceHash, row.fileHash), eq(origins.sourceBlock, row.blockHash)),
              and(eq(origins.targetHash, row.fileHash), eq(origins.targetBlock, row.blockHash)),
            ),
          ),
        )
      : hash
        ? or(eq(origins.sourceHash, hash), eq(origins.targetHash, hash))
        : undefined;
  const parties = or(eq(origins.sourceWallet, wallet ?? ""), eq(origins.targetWallet, wallet ?? ""));
  const rows = await db
    .select()
    .from(origins)
    .where(
      and(
        currentRegistryScope(origins),
        related,
        mine ? and(parties, isNull(origins.confirmedAt)) : isNotNull(origins.confirmedAt),
      ),
    )
    .orderBy(desc(origins.createdAt), desc(origins.id))
    .offset(page * pageSize)
    .limit(pageSize + 1);
  const check = checkCurrentRegistrations();
  const checked = await Promise.all(
    rows.slice(0, pageSize).map(async row => ((await current(row, check)) ? renderOrigin(row, wallet) : null)),
  );
  return { origins: checked.filter(row => row !== null), hasMore: rows.length > pageSize };
});

export const PUT = endpoint(async request => {
  const wallet = await requireWallet(request);
  const input = await jsonBody(request, originProposal);
  const { message } = await prepare(input, wallet);
  return { message };
});

export const POST = endpoint(async request => {
  const wallet = await requireWallet(request);
  const body = await jsonBody(request, z.union([submit, approve]));
  const db = database();
  if ("id" in body) {
    const scope = and(currentRegistryScope(origins), eq(origins.id, body.id));
    const [row] = await db.select().from(origins).where(scope);
    if (!row) throw new ApiError(404, "Không tìm thấy đề xuất nguồn gốc.");
    if (wallet !== row.sourceWallet) throw new ApiError(403, "Chỉ ví bản nguồn mới xác nhận được đề xuất.");
    if (!(await current(row, checkCurrentRegistrations())))
      throw new ApiError(409, "Bản ghi của một phiên bản đã thay đổi.");
    const message = originApproval(row.id, row.message);
    if (!(await client.verifyMessage({ address: addressSchema.parse(wallet), message, signature: body.signature })))
      throw new ApiError(401, "Chữ ký xác nhận không khớp với ví nguồn.");
    await db
      .update(origins)
      .set({ approvalSignature: body.signature, confirmedAt: new Date() })
      .where(and(scope, isNull(origins.confirmedAt)));
    return { id: row.id, confirmed: true };
  }
  const { signature, ...input } = body;
  const { source, target, chainId, contract, message } = await prepare(input, wallet);
  if (!(await client.verifyMessage({ address: addressSchema.parse(wallet), message, signature })))
    throw new ApiError(401, "Chữ ký đề xuất không khớp với ví bản phát triển.");
  return db.transaction(async tx => {
    const key = `work-origins:${chainId}:${contract}:${target.fileHash}:${target.blockHash}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    const scope = and(
      currentRegistryScope(origins),
      eq(origins.targetHash, target.fileHash),
      eq(origins.targetBlock, target.blockHash),
    );
    const [existing] = await tx
      .select()
      .from(origins)
      .where(and(scope, eq(origins.sourceHash, source.fileHash), eq(origins.sourceBlock, source.blockHash)));
    if (existing) {
      if (existing.kind !== input.kind) throw new ApiError(409, "Hai phiên bản đã có quan hệ được đề xuất.");
      return { id: existing.id, confirmed: Boolean(existing.confirmedAt) };
    }
    const [{ total }] = await tx.select({ total: count() }).from(origins).where(scope);
    if (total >= maxSources) throw new ApiError(409, `Mỗi phiên bản có tối đa ${maxSources} bản nguồn.`);
    const confirmed = source.registrant === wallet;
    const [saved] = await tx
      .insert(origins)
      .values({
        chainId,
        contract,
        kind: input.kind,
        message,
        proposalSignature: signature,
        sourceHash: source.fileHash,
        sourceBlock: source.blockHash,
        sourceWallet: source.registrant,
        sourceTitle: source.title,
        targetHash: target.fileHash,
        targetBlock: target.blockHash,
        targetWallet: wallet,
        targetTitle: target.title,
        confirmedAt: confirmed ? new Date() : null,
      })
      .returning({ id: origins.id });
    return { id: saved.id, confirmed };
  });
});

export const DELETE = endpoint(async request => {
  const wallet = await requireWallet(request);
  const { id } = await jsonBody(request, remove);
  const [removed] = await database()
    .delete(origins)
    .where(
      and(
        currentRegistryScope(origins),
        eq(origins.id, id),
        isNull(origins.confirmedAt),
        or(eq(origins.targetWallet, wallet), eq(origins.sourceWallet, wallet)),
      ),
    )
    .returning({ id: origins.id });
  if (!removed) throw new ApiError(404, "Không tìm thấy đề xuất nguồn gốc đang chờ của ví này.");
  return { id: removed.id };
});
