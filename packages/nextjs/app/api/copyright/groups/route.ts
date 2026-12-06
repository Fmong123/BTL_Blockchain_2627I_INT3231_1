import { and, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { database } from "~~/db/client";
import { workDetails, workGroupVersions, workGroups } from "~~/db/schema";
import { requireWallet } from "~~/services/copyright/auth";
import {
  checkCurrentRegistrations,
  currentRegistryScope,
  workForCollaboration,
} from "~~/services/copyright/collaboration";
import { ApiError, endpoint, jsonBody } from "~~/services/copyright/http";
import { hashSchema } from "~~/utils/copyrightDetails";
import { MAX_GROUP_VERSIONS, displayText } from "~~/utils/workCollaboration";
import type { WorkGroup } from "~~/utils/workCollaboration";
import { isWorkType } from "~~/utils/workFiles";

const groupId = z.uuid();
const createGroup = z.strictObject({ fileHash: hashSchema, title: displayText(120) });
const addVersion = z.strictObject({ id: groupId, fileHash: hashSchema });

async function findGroup(id: string) {
  const [group] = await database()
    .select()
    .from(workGroups)
    .where(and(currentRegistryScope(workGroups), eq(workGroups.id, id)));
  return group;
}

function groupVersions(id: string) {
  return database()
    .select()
    .from(workGroupVersions)
    .where(and(currentRegistryScope(workGroupVersions), eq(workGroupVersions.groupId, id)))
    .orderBy(workGroupVersions.addedAt, workGroupVersions.fileHash);
}

async function loadGroup(id: string, check = checkCurrentRegistrations()): Promise<WorkGroup | null> {
  const group = await findGroup(id);
  if (!group) return null;
  const items = await groupVersions(id);
  const checked = await Promise.all(items.map(async item => ((await check(item)) === group.owner ? item : null)));
  const current = checked.filter(item => item !== null);
  if (!current.length) return null;
  const metadata = await database()
    .select({
      fileHash: workDetails.fileHash,
      blockHash: workDetails.blockHash,
      releaseUrls: workDetails.releaseUrls,
      experienceUrl: workDetails.experienceUrl,
    })
    .from(workDetails)
    .where(
      and(
        currentRegistryScope(workDetails),
        eq(workDetails.registrant, group.owner),
        inArray(
          workDetails.fileHash,
          current.map(item => item.fileHash),
        ),
      ),
    );
  const links = new Map(metadata.map(row => [row.fileHash + row.blockHash, row]));
  return {
    id,
    owner: group.owner,
    title: group.title,
    versions: current.flatMap(item => {
      if (!isWorkType(item.workType)) return [];
      const row = links.get(item.fileHash + item.blockHash);
      return [
        {
          fileHash: hashSchema.parse(item.fileHash),
          title: item.title,
          workType: item.workType,
          releaseUrls: row?.releaseUrls ?? (row?.experienceUrl ? [row.experienceUrl] : []),
        },
      ];
    }),
  };
}

export const GET = endpoint(async request => {
  const params = new URL(request.url).searchParams;
  if (params.has("id")) {
    const group = await loadGroup(groupId.parse(params.get("id")));
    if (!group) throw new ApiError(404, "Không tìm thấy hồ sơ phiên bản trên mạng hiện tại.");
    return { group };
  }
  const fileHash = hashSchema.parse(params.get("hash"));
  const candidates = await database()
    .select({ groupId: workGroupVersions.groupId, blockHash: workGroupVersions.blockHash })
    .from(workGroupVersions)
    .where(and(currentRegistryScope(workGroupVersions), eq(workGroupVersions.fileHash, fileHash)));
  const check = checkCurrentRegistrations();
  for (const candidate of candidates) {
    const owner = await check({ fileHash, blockHash: candidate.blockHash });
    if (owner) return { group: await loadGroup(candidate.groupId, check) };
  }
  return { group: null };
});

function versionFields(work: Awaited<ReturnType<typeof workForCollaboration>>, id: string) {
  return {
    chainId: work.chainId,
    contract: work.contract,
    fileHash: work.fileHash,
    blockHash: work.blockHash,
    groupId: id,
    title: work.title,
    workType: work.workType,
  };
}

export const POST = endpoint(async request => {
  const owner = await requireWallet(request);
  const { fileHash, title } = await jsonBody(request, createGroup);
  const work = await workForCollaboration(fileHash, owner);
  const id = await database().transaction(async tx => {
    const [group] = await tx
      .insert(workGroups)
      .values({ chainId: work.chainId, contract: work.contract, owner, title })
      .returning({ id: workGroups.id });
    const [linked] = await tx
      .insert(workGroupVersions)
      .values(versionFields(work, group.id))
      .onConflictDoNothing()
      .returning({ groupId: workGroupVersions.groupId });
    if (!linked) throw new ApiError(409, "Phiên bản đã thuộc một hồ sơ.");
    return group.id;
  });
  return { id };
});

export const PUT = endpoint(async request => {
  const owner = await requireWallet(request);
  const { id, fileHash } = await jsonBody(request, addVersion);
  const current = await findGroup(id);
  if (!current) throw new ApiError(404, "Không tìm thấy hồ sơ phiên bản trên mạng hiện tại.");
  if (current.owner !== owner) throw new ApiError(403, "Chỉ ví tạo hồ sơ mới được thêm phiên bản.");
  const [work, members] = await Promise.all([workForCollaboration(fileHash, owner), groupVersions(id)]);
  const check = checkCurrentRegistrations();
  let hasCurrentVersion = false;
  for (const member of members) {
    if ((member.fileHash === fileHash && member.blockHash === work.blockHash) || (await check(member)) === owner) {
      hasCurrentVersion = true;
      break;
    }
  }
  if (!hasCurrentVersion) throw new ApiError(404, "Không tìm thấy hồ sơ phiên bản trên mạng hiện tại.");
  await database().transaction(async tx => {
    const [group] = await tx
      .select({ id: workGroups.id })
      .from(workGroups)
      .where(and(currentRegistryScope(workGroups), eq(workGroups.id, id), eq(workGroups.owner, owner)))
      .for("update");
    if (!group) throw new ApiError(404, "Không tìm thấy hồ sơ phiên bản.");
    const [existing] = await tx
      .select({ groupId: workGroupVersions.groupId })
      .from(workGroupVersions)
      .where(
        and(
          currentRegistryScope(workGroupVersions),
          eq(workGroupVersions.fileHash, fileHash),
          eq(workGroupVersions.blockHash, work.blockHash),
        ),
      );
    if (existing?.groupId === id) return;
    if (existing) throw new ApiError(409, "Phiên bản đã thuộc một hồ sơ khác.");
    const [{ total }] = await tx
      .select({ total: count() })
      .from(workGroupVersions)
      .where(eq(workGroupVersions.groupId, id));
    if (total >= MAX_GROUP_VERSIONS) throw new ApiError(409, `Mỗi hồ sơ có tối đa ${MAX_GROUP_VERSIONS} phiên bản.`);
    const [linked] = await tx
      .insert(workGroupVersions)
      .values(versionFields(work, id))
      .onConflictDoNothing()
      .returning({ groupId: workGroupVersions.groupId });
    if (!linked) throw new ApiError(409, "Phiên bản vừa được thêm vào một hồ sơ khác.");
  });
  return { id };
});
