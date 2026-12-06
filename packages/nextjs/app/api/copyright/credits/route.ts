import { and, count, desc, eq, isNull, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { zeroAddress } from "viem";
import { z } from "zod";
import { copyrightAbi } from "~~/copyright.config";
import { database } from "~~/db/client";
import { workCredits } from "~~/db/schema";
import { requireWallet, signatureSchema } from "~~/services/copyright/auth";
import { client, registryAddress } from "~~/services/copyright/chain";
import {
  checkCurrentRegistrations,
  currentRegistryScope,
  lockWorkCredits,
  workForCollaboration,
} from "~~/services/copyright/collaboration";
import { ApiError, appOrigin, endpoint, jsonBody } from "~~/services/copyright/http";
import { addressSchema, hashSchema } from "~~/utils/copyrightDetails";
import { MAX_WORK_CREDITS, creditMessage, displayText } from "~~/utils/workCollaboration";

const invite = z.strictObject({
  fileHash: hashSchema,
  recipient: addressSchema,
  name: displayText(120),
  role: displayText(80),
});
const confirm = z.strictObject({ id: z.uuid(), signature: signatureSchema });
const cancel = z.strictObject({ id: z.uuid() });
const inboxPageSize = 20;
const inboxCursor = z.tuple([z.iso.datetime(), z.uuid()]);

function publicCredit(row: typeof workCredits.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    role: row.role,
    confirmedAt: row.confirmedAt,
    signer: row.confirmedAt ? row.recipient : null,
  };
}

function invitation(
  row: Pick<typeof workCredits.$inferSelect, "id" | "fileHash" | "name" | "role" | "message" | "confirmedAt">,
) {
  return {
    id: row.id,
    fileHash: row.fileHash,
    name: row.name,
    role: row.role,
    message: row.message,
    confirmedAt: row.confirmedAt,
  };
}

export const GET = endpoint(async request => {
  const params = new URL(request.url).searchParams;
  const db = database();
  const check = checkCurrentRegistrations();
  if (params.get("inbox") === "1") {
    const recipient = await requireWallet(request);
    const cursor = params.has("before") ? inboxCursor.parse(params.get("before")?.split(",")) : undefined;
    const rows = await db
      .select({
        id: workCredits.id,
        fileHash: workCredits.fileHash,
        blockHash: workCredits.blockHash,
        inviter: workCredits.inviter,
        name: workCredits.name,
        role: workCredits.role,
        message: workCredits.message,
        confirmedAt: workCredits.confirmedAt,
        // PostgreSQL retains microseconds that JavaScript Date drops.
        cursorTime: sql<string>`to_char(${workCredits.createdAt} at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
      })
      .from(workCredits)
      .where(
        and(
          currentRegistryScope(workCredits),
          eq(workCredits.recipient, recipient),
          isNull(workCredits.confirmedAt),
          cursor
            ? sql`(${workCredits.createdAt}, ${workCredits.id}) < (${cursor[0]}::timestamptz, ${cursor[1]}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(workCredits.createdAt), desc(workCredits.id))
      .limit(inboxPageSize + 1);
    const page = rows.slice(0, inboxPageSize);
    const last = page.at(-1);
    const incoming = await Promise.all(
      page.map(async row => {
        if ((await check(row)) !== row.inviter) return null;
        const [, , title] = await client.readContract({
          address: registryAddress(),
          abi: copyrightAbi,
          functionName: "works",
          args: [hashSchema.parse(row.fileHash)],
        });
        return { ...invitation(row), title };
      }),
    );
    return {
      invitations: incoming.filter(row => row !== null),
      nextCursor: last && rows.length > inboxPageSize ? `${last.cursorTime},${last.id}` : null,
    };
  }

  const hash = hashSchema.parse(params.get("hash"));
  const recipient = params.get("mine") === "1" ? await requireWallet(request) : undefined;
  const inviter = params.get("manage") === "1" ? await requireWallet(request) : undefined;
  const rows = await db
    .select()
    .from(workCredits)
    .where(
      and(
        currentRegistryScope(workCredits),
        eq(workCredits.fileHash, hash),
        recipient ? eq(workCredits.recipient, recipient) : undefined,
        inviter ? eq(workCredits.inviter, inviter) : undefined,
      ),
    )
    .orderBy(workCredits.createdAt, workCredits.id);
  const checked = await Promise.all(rows.map(async row => ((await check(row)) === row.inviter ? row : null)));
  const records = checked.filter(row => row !== null);
  if (recipient) return { invitations: records.map(invitation) };
  return {
    credits: records.filter(row => inviter || row.confirmedAt).map(publicCredit),
    hasPending: records.some(row => !row.confirmedAt),
  };
});

export const PUT = endpoint(async request => {
  const inviter = await requireWallet(request);
  const { fileHash, recipient, name, role } = await jsonBody(request, invite);
  if (recipient === zeroAddress || recipient === inviter) {
    throw new ApiError(400, "Nhập địa chỉ ví của người được mời, khác ví đăng ký và ví 0.");
  }
  const work = await workForCollaboration(fileHash, inviter);
  const scope = and(
    currentRegistryScope(workCredits),
    eq(workCredits.fileHash, fileHash),
    eq(workCredits.blockHash, work.blockHash),
  );
  const id = randomUUID();
  const message = creditMessage({ ...work, origin: appOrigin().origin, inviter, recipient, id, name, role });
  return database().transaction(async tx => {
    await lockWorkCredits(tx, fileHash, work.blockHash);
    const [existing] = await tx
      .select()
      .from(workCredits)
      .where(and(scope, eq(workCredits.recipient, recipient), eq(workCredits.role, role)));
    if (existing) {
      if (existing.name !== name) throw new ApiError(409, "Ví này đã có lời mời cho vai trò đã chọn.");
      return { credit: publicCredit(existing) };
    }
    const [{ total }] = await tx.select({ total: count() }).from(workCredits).where(scope);
    if (total >= MAX_WORK_CREDITS) throw new ApiError(409, `Mỗi phiên bản có tối đa ${MAX_WORK_CREDITS} lời mời.`);
    const [row] = await tx
      .insert(workCredits)
      .values({
        id,
        chainId: work.chainId,
        contract: work.contract,
        fileHash,
        blockHash: work.blockHash,
        inviter,
        recipient,
        name,
        role,
        message,
      })
      .returning();
    return { credit: publicCredit(row) };
  });
});

export const POST = endpoint(async request => {
  const wallet = await requireWallet(request);
  const { id, signature } = await jsonBody(request, confirm);
  const db = database();
  const scope = and(currentRegistryScope(workCredits), eq(workCredits.id, id));
  const [row] = await db.select().from(workCredits).where(scope);
  if (!row) throw new ApiError(404, "Không tìm thấy lời mời xác nhận.");
  if (wallet !== row.recipient) throw new ApiError(403, "Chỉ ví được mời mới ký xác nhận được.");
  if ((await checkCurrentRegistrations()(row)) !== row.inviter)
    throw new ApiError(409, "Bản ghi của lời mời đã thay đổi.");
  if (!(await client.verifyMessage({ address: addressSchema.parse(wallet), message: row.message, signature }))) {
    throw new ApiError(401, "Chữ ký không khớp lời mời hoặc ví được mời.");
  }
  if (row.confirmedAt) return { credit: publicCredit(row) };
  const [saved] = await db
    .update(workCredits)
    .set({ signature, confirmedAt: new Date() })
    .where(and(scope, isNull(workCredits.confirmedAt)))
    .returning();
  const result = saved ?? (await db.select().from(workCredits).where(scope))[0];
  if (!result) throw new ApiError(404, "Lời mời đã được thu hồi.");
  return { credit: publicCredit(result) };
});

export const DELETE = endpoint(async request => {
  const inviter = await requireWallet(request);
  const { id } = await jsonBody(request, cancel);
  const [removed] = await database()
    .delete(workCredits)
    .where(
      and(
        currentRegistryScope(workCredits),
        eq(workCredits.id, id),
        eq(workCredits.inviter, inviter),
        isNull(workCredits.confirmedAt),
      ),
    )
    .returning({ id: workCredits.id });
  if (!removed) throw new ApiError(404, "Không tìm thấy lời mời đang chờ do ví này tạo.");
  return { id: removed.id };
});
