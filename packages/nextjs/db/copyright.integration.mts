import nextEnv from "@next/env";
import { sealData } from "iron-session";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import { Pool } from "pg";
import {
  concatHex,
  createPublicClient,
  createWalletClient,
  encodeAbiParameters,
  http,
  keccak256,
  sha256,
  stringToHex,
} from "viem";
import { mnemonicToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { parseSiweMessage } from "viem/siwe";

const { default: deployedContracts } = createRequire(import.meta.url)(
  "../contracts/deployedContracts.ts",
) as typeof import("../contracts/deployedContracts");

nextEnv.loadEnvConfig(process.cwd(), true);
const origin = new URL(process.env.SIWE_ORIGIN || "http://localhost:3000");
const rpc = new URL(process.env.COPYRIGHT_RPC_URL || "http://127.0.0.1:8545");
const databaseUrl = process.env.DATABASE_URL;
const secret = process.env.IRON_SESSION_SECRET;
if (
  (process.env.NEXT_PUBLIC_COPYRIGHT_NETWORK && process.env.NEXT_PUBLIC_COPYRIGHT_NETWORK !== "hardhat") ||
  !databaseUrl ||
  !secret ||
  [origin, rpc, new URL(databaseUrl)].some(url => !["127.0.0.1", "localhost"].includes(url.hostname))
) {
  throw new Error("Integration tests require an isolated local app, PostgreSQL, Hardhat and session secret.");
}

const mnemonic = "test test test test test test test test test test test junk";
const issuer = mnemonicToAccount(mnemonic, { addressIndex: 0 });
const recipient = mnemonicToAccount(mnemonic, { addressIndex: 1 });
const issuerAddress = issuer.address.toLowerCase();
const publicClient = createPublicClient({ chain: hardhat, transport: http(rpc.href) });
const walletClient = createWalletClient({ account: issuer, chain: hardhat, transport: http(rpc.href) });
const localDeployment = Object.entries(deployedContracts).find(([id]) => Number(id) === hardhat.id)?.[1].WorkRegistry;
if (!localDeployment) throw new Error("Deploy WorkRegistry locally before running isolated integration tests.");
const { address, abi } = localDeployment;
const db = new Pool({ connectionString: databaseUrl });

async function sealFile(fileHash: `0x${string}`) {
  const salt = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  const data = concatHex([
    stringToHex("BQS-SEAL-V1:"),
    sha256(
      encodeAbiParameters(
        [{ type: "uint256" }, { type: "address" }, { type: "bytes32" }, { type: "bytes32" }],
        [BigInt(hardhat.id), issuer.address, fileHash, salt],
      ),
    ),
  ]);
  const transactionHash = await walletClient.sendTransaction({ to: issuer.address, value: 0n, data });
  await publicClient.waitForTransactionReceipt({ hash: transactionHash });
  return { version: 1, chainId: hardhat.id, wallet: issuerAddress, fileHash, salt, transactionHash };
}

async function api(
  path: string,
  status: number,
  options: {
    method?: string;
    body?: unknown;
    wallet?: string;
    cookie?: string;
    from?: string;
  } = {},
) {
  const response = await fetch(new URL("/api/copyright/" + path, origin), {
    method: options.method,
    headers: {
      Origin: options.from ?? origin.origin,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
      ...(options.wallet ? { "x-wallet": options.wallet } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify({ path, data }));
  return { data, cookies: response.headers.getSetCookie() };
}

function cookie(cookies: string[], name: string) {
  const value = cookies.find(header => header.startsWith(name + "="));
  assert.ok(value);
  return value.split(";")[0];
}

async function challenge(account: typeof issuer, previous?: string) {
  const result = await api("session", 200, { method: "POST", body: { wallet: account.address }, cookie: previous });
  const message: string = result.data.message;
  return {
    body: { message, signature: await account.signMessage({ message }) },
    cookie: cookie(result.cookies, "bqs-challenge"),
  };
}

async function login(account: typeof issuer, checkReplay = false) {
  const proof = await challenge(account);
  const result = await api("session", 200, { method: "POST", ...proof });
  assert.equal(result.data.wallet, account.address.toLowerCase());
  if (checkReplay) await api("session", 401, { method: "POST", ...proof });
  const session = result.cookies.find(header => header.startsWith("bqs-session="));
  assert.match(session ?? "", /HttpOnly/i);
  assert.match(session ?? "", /SameSite=Strict/i);
  return { wallet: account.address, cookie: cookie(result.cookies, "bqs-session") };
}

try {
  const a = await login(issuer, true);
  const b = await login(recipient);
  const expired = await challenge(issuer);
  await db.query("UPDATE siwe_challenges SET expires_at = now() - interval '1 second' WHERE nonce = $1", [
    parseSiweMessage(expired.body.message).nonce,
  ]);
  await api("session", 401, { method: "POST", ...expired });
  const wrongMessage = await challenge(issuer);
  await api("session", 401, {
    method: "POST",
    ...wrongMessage,
    body: {
      ...wrongMessage.body,
      message: wrongMessage.body.message.replace(origin.host, "example.invalid"),
    },
  });
  const badSignature = await challenge(issuer);
  await api("session", 401, {
    method: "POST",
    ...badSignature,
    body: {
      ...badSignature.body,
      signature: await recipient.signMessage({ message: badSignature.body.message }),
    },
  });
  const oldCookie =
    "bqs-session=" +
    encodeURIComponent(
      await sealData({ wallet: issuerAddress, expiresAt: Date.now() - 1000 }, { password: secret, ttl: 8 * 3600 }),
    );
  await api("profile", 401, { ...a, cookie: oldCookie });
  const otherChainCookie =
    "bqs-session=" +
    encodeURIComponent(
      await sealData(
        { wallet: issuerAddress, expiresAt: Date.now() + 60000, chainId: 11155111 },
        { password: secret, ttl: 8 * 3600 },
      ),
    );
  await api("profile", 401, { ...a, cookie: otherChainCookie });
  assert.equal((await api("session", 200, { cookie: otherChainCookie })).data.wallet, null);
  await api("profile", 401);
  await api("profile", 403, { ...a, wallet: b.wallet });
  console.log("PASS: SIWE login, replay, origin/domain, expiry, wrong signer and wallet switch");

  const profile = {
    kind: "organization",
    name: "Tổ chức mẫu",
    role: "Đại diện",
    isPublic: true,
    organizationCode: "MÃ-RIÊNG",
    authority: "THÔNG-TIN-RIÊNG",
    website: "https://example.org",
  };
  await api("profile", 403, { ...a, method: "PUT", body: profile, from: "https://example.invalid" });
  await api("profile", 400, { ...b, method: "PUT", body: { ...profile, wallet: issuer.address } });
  await api("profile", 200, { ...a, method: "PUT", body: profile });
  const owned = await api("profile", 200, a);
  assert.equal(owned.data.profile.authority, profile.authority);
  const publicPath = "profile?wallet=" + a.wallet;
  const shared = (await api(publicPath, 200)).data.profile;
  assert.deepEqual(Object.keys(shared).sort(), ["kind", "name", "role", "website"]);
  assert.equal(shared.name, profile.name);
  await api("profile", 200, { ...a, method: "PUT", body: { ...profile, isPublic: false } });
  assert.equal((await api(publicPath, 200)).data.profile, null);
  console.log("PASS: profile persistence, wallet binding and public field allowlist");

  const fileHash = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  const privateProof = await sealFile(fileHash);
  const sealPath = "seals?hash=" + fileHash;
  assert.equal((await api(sealPath, 200)).data.seal, null);
  const workPath = "work?hash=" + fileHash;
  const grantWork = await walletClient.writeContract({
    address,
    abi,
    functionName: "registerWork",
    args: [fileHash, "Tác phẩm thử nghiệm", "", 0],
  });
  await publicClient.waitForTransactionReceipt({ hash: grantWork });
  assert.equal((await api(sealPath, 200)).data.seal, null);
  await api("seals", 400, { ...a, method: "PUT", body: { ...privateProof, chainId: 1 } });
  await api("seals", 403, { ...b, method: "PUT", body: privateProof });
  await api("seals", 409, { ...a, method: "PUT", body: { ...privateProof, salt: "0x" + "42".repeat(32) } });
  await api("seals", 409, { ...a, method: "PUT", body: await sealFile(fileHash) });
  await api("seals", 200, { ...a, method: "PUT", body: privateProof });
  await api("seals", 200, { ...a, method: "PUT", body: privateProof });
  assert.deepEqual((await api(sealPath, 200)).data.seal.proof, privateProof);
  console.log(
    "PASS: sealed before registration, wrong wallet/network/salt and late seal rejection, voluntary publication",
  );
  const details = {
    category: "Logo / thiết kế",
    language: "Tiếng Việt",
    creationDate: "2026-11-19",
    publicationDate: "",
    parties: [
      { name: "Tác giả A", role: "Người sáng tác" },
      { name: "Chủ quyền A", role: "Chủ sở hữu quyền" },
      { name: "Đại diện B", role: "Đại diện / quản lý" },
    ],
    basis: "Tự sáng tạo",
    certificate: "",
    experienceUrl: "https://youtu.be/dQw4w9WgXcQ?t=30",
    aiUsage: "assisted",
    aiDisclosure: "Con người lên ý tưởng gốc và chỉnh sửa hậu kỳ.",
    aiTrainingPolicy: "disallow",
  };
  await api(workPath, 403, { ...b, method: "PUT", body: details });
  await api(workPath, 400, {
    ...a,
    method: "PUT",
    body: { ...details, experienceUrl: "https://youtube.com.example.invalid/watch?v=dQw4w9WgXcQ" },
  });
  await api(workPath, 200, { ...a, method: "PUT", body: details });
  await api(workPath, 400, {
    ...a,
    method: "PUT",
    body: { ...details, parties: [details.parties[0]] },
  });
  const youtube = "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  assert.deepEqual((await api(workPath, 200)).data.details.releaseUrls, [youtube]);
  const historyPath = workPath + "&history=1";
  await api(historyPath, 401);
  await api(historyPath, 403, b);
  await api(workPath, 200, { ...a, method: "PUT", body: details });
  const firstHistory = (await api(historyPath, 200, a)).data.history;
  assert.equal(firstHistory.length, 1);
  assert.equal(firstHistory[0].editor, issuerAddress);
  const currentReleaseUrls = [
    youtube,
    "https://open.spotify.com/track/0123456789ABCDEFGHIJKL",
    "https://soundcloud.com/bqs-demo/bai-nhac",
  ];
  await api(workPath, 200, { ...a, method: "PUT", body: { ...details, releaseUrls: currentReleaseUrls } });
  assert.deepEqual((await api(workPath, 200)).data.details.releaseUrls, currentReleaseUrls);
  const releaseHistory = (await api(historyPath, 200, a)).data.history;
  assert.deepEqual(
    releaseHistory.map((item: { details: { releaseUrls: string[] } }) => item.details.releaseUrls),
    [currentReleaseUrls, [youtube]],
  );
  console.log("PASS: work dossier authorization, release URLs and revision history");

  const versionHash = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  const otherOwnerHash = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  const versionTx = await walletClient.writeContract({
    address,
    abi,
    functionName: "registerWork",
    args: [versionHash, "Bản phối kiểm thử", "", 1],
  });
  await publicClient.waitForTransactionReceipt({ hash: versionTx });
  const otherOwnerClient = createWalletClient({ account: recipient, chain: hardhat, transport: http(rpc.href) });
  const otherOwnerTx = await otherOwnerClient.writeContract({
    address,
    abi,
    functionName: "registerWork",
    args: [otherOwnerHash, "Bản của ví nhận", "", 2],
  });
  await publicClient.waitForTransactionReceipt({ hash: otherOwnerTx });
  const groupBody = { fileHash, title: "Hồ sơ phiên bản kiểm thử" };
  await api("groups", 401, { method: "POST", body: groupBody });
  await api("groups", 403, { ...b, method: "POST", body: groupBody });
  const { id: groupId } = (await api("groups", 200, { ...a, method: "POST", body: groupBody })).data;
  await api("groups", 409, { ...a, method: "POST", body: groupBody });
  await api("groups", 403, { ...b, method: "PUT", body: { id: groupId, fileHash: otherOwnerHash } });
  await api("groups", 403, { ...a, method: "PUT", body: { id: groupId, fileHash: otherOwnerHash } });
  const add = { ...a, method: "PUT", body: { id: groupId, fileHash: versionHash } };
  await Promise.all([api("groups", 200, add), api("groups", 200, add)]);
  const group = (await api("groups?id=" + groupId, 200)).data.group;
  assert.deepEqual(
    group.versions.map((version: { fileHash: string }) => version.fileHash),
    [fileHash, versionHash],
  );
  assert.deepEqual(group.versions[0].releaseUrls, currentReleaseUrls);
  assert.equal((await api("groups?hash=" + versionHash, 200)).data.group.id, groupId);
  assert.equal((await api("groups?hash=" + otherOwnerHash, 200)).data.group, null);
  const staleBlock = "0x" + randomBytes(32).toString("hex");
  const previousVersion = await db.query(
    "SELECT block_hash FROM work_group_versions WHERE group_id = $1 AND file_hash = $2",
    [groupId, versionHash],
  );
  await db.query("UPDATE work_group_versions SET block_hash = $1 WHERE group_id = $2 AND file_hash = $3", [
    staleBlock,
    groupId,
    versionHash,
  ]);
  assert.equal((await api("groups?hash=" + versionHash, 200)).data.group, null);
  assert.equal((await api("groups?id=" + groupId, 200)).data.group.versions.length, 1);
  await db.query("UPDATE work_group_versions SET block_hash = $1 WHERE group_id = $2 AND file_hash = $3", [
    previousVersion.rows[0].block_hash,
    groupId,
    versionHash,
  ]);

  const sameOwnerOrigin = { sourceHash: fileHash, targetHash: versionHash, kind: "remix" };
  const crossWalletOrigin = { sourceHash: versionHash, targetHash: otherOwnerHash, kind: "recording" };
  const graphPath = "origins?group=" + groupId;
  const prepare = (body: typeof sameOwnerOrigin, session: typeof a) =>
    api("origins", 200, { ...session, method: "PUT", body });
  await api("origins", 403, { ...a, method: "PUT", body: crossWalletOrigin });
  await api("origins", 409, {
    ...a,
    method: "PUT",
    body: { ...sameOwnerOrigin, sourceHash: versionHash, targetHash: fileHash },
  });
  await api("origins", 400, { ...a, method: "PUT", body: { ...sameOwnerOrigin, targetHash: fileHash } });
  const { data: sameOwner } = await prepare(sameOwnerOrigin, a);
  const firstOrigin = (
    await api("origins", 200, {
      ...a,
      method: "POST",
      body: { ...sameOwnerOrigin, signature: await issuer.signMessage({ message: sameOwner.message }) },
    })
  ).data;
  assert.equal(firstOrigin.confirmed, true);
  const { data: crossWallet } = await prepare(crossWalletOrigin, b);
  const signedOrigin = {
    ...crossWalletOrigin,
    signature: await recipient.signMessage({ message: crossWallet.message }),
  };
  await api("origins", 401, { ...b, method: "POST", body: { ...signedOrigin, kind: "edit" } });
  const pendingOrigin = (await api("origins", 200, { ...b, method: "POST", body: signedOrigin })).data;
  assert.equal(pendingOrigin.confirmed, false);
  assert.equal((await api("origins", 200, { ...b, method: "POST", body: signedOrigin })).data.id, pendingOrigin.id);
  assert.deepEqual(
    (await api(graphPath, 200)).data.origins.map(row => row.id),
    [firstOrigin.id],
  );
  await api("origins?mine=1", 401);
  const [requestOrigin] = (await api("origins?mine=1", 200, a)).data.origins;
  assert.equal(requestOrigin.id, pendingOrigin.id);
  assert.equal((await api("origins?mine=1", 200, b)).data.origins[0].approvalMessage, undefined);
  const approval = {
    id: pendingOrigin.id,
    signature: await issuer.signMessage({ message: requestOrigin.approvalMessage }),
  };
  await api("origins", 403, { ...b, method: "POST", body: approval });
  await api("origins", 401, { ...a, method: "POST", body: { ...approval, signature: signedOrigin.signature } });
  await api("origins", 200, { ...a, method: "POST", body: approval });
  assert.deepEqual((await api("origins?mine=1", 200, a)).data.origins, []);
  assert.equal((await api("origins?hash=" + otherOwnerHash, 200)).data.origins[0].sourceHash, versionHash);
  assert.deepEqual(
    (await api(graphPath, 200)).data.origins.map(row => row.id).sort(),
    [firstOrigin.id, pendingOrigin.id].sort(),
  );
  const cancelableOrigin = { sourceHash: fileHash, targetHash: otherOwnerHash, kind: "adaptation" };
  const { data: cancelablePrepared } = await prepare(cancelableOrigin, b);
  const cancelablePending = (
    await api("origins", 200, {
      ...b,
      method: "POST",
      body: { ...cancelableOrigin, signature: await recipient.signMessage({ message: cancelablePrepared.message }) },
    })
  ).data;
  await api("origins", 200, { ...b, method: "DELETE", body: { id: cancelablePending.id } });
  await api("origins", 404, { ...a, method: "DELETE", body: { id: cancelablePending.id } });
  await api("origins", 404, { ...a, method: "DELETE", body: { id: pendingOrigin.id } });
  console.log(
    "PASS: directed provenance, single wallet and dual wallet signatures, private requests, cancellation and group graph",
  );

  const invite = { fileHash, recipient: b.wallet, name: "Cộng tác viên thử", role: "Dựng MV" };
  await api("credits", 403, { ...b, method: "PUT", body: { ...invite, recipient: a.wallet } });
  await api("credits", 400, { ...a, method: "PUT", body: { ...invite, role: "Dựng\nMV" } });
  const { credit: pending } = (await api("credits", 200, { ...a, method: "PUT", body: invite })).data;
  const { credit: duplicate } = (await api("credits", 200, { ...a, method: "PUT", body: invite })).data;
  assert.equal(duplicate.id, pending.id);
  assert.equal(pending.signer, null);
  assert.equal(pending.confirmedAt, null);
  const { credit: second } = (
    await api("credits", 200, { ...a, method: "PUT", body: { ...invite, fileHash: versionHash } })
  ).data;
  const creditPath = "credits?hash=" + fileHash;
  await api(creditPath + "&mine=1", 401);
  await api(creditPath + "&manage=1", 401);
  assert.deepEqual((await api(creditPath, 200)).data, { credits: [], hasPending: true });
  assert.deepEqual((await api(creditPath + "&manage=1", 200, b)).data.credits, []);
  assert.equal((await api(creditPath + "&manage=1", 200, a)).data.credits[0].name, invite.name);
  const incoming = (await api("credits?inbox=1", 200, b)).data.invitations;
  assert.equal(incoming.length, 2);
  assert.deepEqual((await api("credits?inbox=1", 200, a)).data.invitations, []);
  const [mine] = (await api(creditPath + "&mine=1", 200, b)).data.invitations;
  assert.ok(mine.message.includes(fileHash) && mine.message.includes(grantWork) && mine.message.includes("Dựng MV"));
  const confirmation = { id: mine.id, signature: await recipient.signMessage({ message: mine.message }) };
  await api("credits", 403, { ...a, method: "POST", body: confirmation });
  await api("credits", 401, { ...b, method: "POST", body: { ...confirmation, id: second.id } });
  await api("credits", 401, {
    ...b,
    method: "POST",
    body: {
      ...confirmation,
      signature: await recipient.signMessage({ message: mine.message.replace("Dựng MV", "Sáng tác") }),
    },
  });
  await api("credits", 200, { ...b, method: "POST", body: confirmation });
  const publicCredit = (await api(creditPath, 200)).data.credits[0];
  assert.equal(publicCredit.signer, b.wallet.toLowerCase());
  assert.ok(publicCredit.confirmedAt);
  assert.ok(!("message" in publicCredit) && !("signature" in publicCredit));
  const replay = (await api("credits", 200, { ...b, method: "POST", body: confirmation })).data.credit;
  assert.equal(replay.confirmedAt, publicCredit.confirmedAt);
  await api("credits", 404, { ...a, method: "DELETE", body: { id: pending.id } });
  await api("credits", 404, { ...b, method: "DELETE", body: { id: second.id } });
  await api("credits", 200, { ...a, method: "DELETE", body: { id: second.id } });
  assert.deepEqual((await api("credits?hash=" + versionHash, 200)).data, { credits: [], hasPending: false });
  await api("credits", 404, { ...b, method: "POST", body: { ...confirmation, id: second.id } });
  console.log("PASS: grouped versions, stale block filtering, private pending credits, confirmation and withdrawal");

  const paginationIds: string[] = [];
  for (let i = 0; i < 21; i++) {
    const { data } = await api("credits", 200, {
      ...a,
      method: "PUT",
      body: { ...invite, fileHash: i === 20 ? fileHash : versionHash, role: "Vai trò kiểm thử " + i },
    });
    paginationIds.push(data.credit.id);
  }
  // IDs break ties when several invitations have the exact same timestamp.
  await db.query("UPDATE work_credits SET created_at = $1 WHERE id = ANY($2::uuid[])", [
    "2026-01-01T00:00:00.123456Z",
    paginationIds,
  ]);
  const inboxPath = "credits?inbox=1";
  const { data: firstInboxPage } = await api(inboxPath, 200, b);
  assert.equal(firstInboxPage.invitations.length, 20);
  assert.ok(firstInboxPage.nextCursor);
  const earlier = inboxPath + "&before=" + encodeURIComponent(firstInboxPage.nextCursor);
  // Pagination remains valid when the cursor row is removed between requests.
  await api("credits", 200, { ...a, method: "DELETE", body: { id: firstInboxPage.invitations.at(-1).id } });
  const { data: secondInboxPage } = await api(earlier, 200, b);
  assert.equal(secondInboxPage.invitations.length, 1);
  assert.equal(secondInboxPage.nextCursor, null);
  assert.deepEqual(
    [...firstInboxPage.invitations, ...secondInboxPage.invitations].map(item => item.id).sort(),
    paginationIds.sort(),
  );
  console.log("PASS: invitation inbox pagination with tied timestamps and a withdrawn cursor row");

  const registrationHash = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  const registrationBody = {
    fileHash: registrationHash,
    title: "Tác phẩm theo quy trình",
    description: "Hồ sơ đầy đủ trước khi ghi nhận",
    workType: 2,
    details: {
      ...details,
      parties: [
        { name: "Tác giả A", role: "Người sáng tác" },
        { name: "Chủ quyền A", role: "Chủ sở hữu quyền" },
      ],
    },
    rightsConfirmed: true,
    publicConfirmed: true,
  };
  await api("registration", 401, { method: "PUT", body: registrationBody });
  await api("registration", 400, { ...a, method: "PUT", body: { ...registrationBody, rightsConfirmed: false } });
  await api("registration", 409, { ...a, method: "PUT", body: { ...registrationBody, fileHash } });
  await api("registration", 200, { ...a, method: "PUT", body: registrationBody });
  // Drafts can predate both preparation IDs and the release URL array.
  await db.query(
    `UPDATE registration_drafts
     SET preparation_id = 'legacy',
         payload = jsonb_set(payload, '{details}', ((payload->'details') - 'releaseUrls'::text) || $2::jsonb)
     WHERE file_hash = $1`,
    [registrationHash, JSON.stringify({ experienceUrl: youtube })],
  );
  assert.equal((await api("work?hash=" + registrationHash, 200)).data.details, null);
  assert.equal(
    (await db.query("SELECT count(*) FROM registration_drafts WHERE file_hash = $1", [registrationHash])).rows[0].count,
    "1",
  );
  const registrationTx = await walletClient.writeContract({
    address,
    abi,
    functionName: "registerWork",
    args: [registrationHash, registrationBody.title, registrationBody.description, 2],
  });
  await publicClient.waitForTransactionReceipt({ hash: registrationTx });
  const completion = { fileHash: registrationHash, txHash: registrationTx };
  await api("registration", 403, { ...b, method: "POST", body: completion });
  await api("registration", 403, { ...a, method: "POST", body: { ...completion, txHash: grantWork } });
  const mismatchHash = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  await api("registration", 200, { ...a, method: "PUT", body: { ...registrationBody, fileHash: mismatchHash } });
  const mismatchTx = await walletClient.writeContract({
    address,
    abi,
    functionName: "registerWork",
    args: [mismatchHash, "Thông tin khác nháp", registrationBody.description, 2],
  });
  await publicClient.waitForTransactionReceipt({ hash: mismatchTx });
  await api("registration", 409, { ...a, method: "POST", body: { fileHash: mismatchHash, txHash: mismatchTx } });
  const completed = (await api("registration", 200, { ...a, method: "POST", body: completion })).data;
  assert.equal(completed.details.basis, registrationBody.details.basis);
  assert.deepEqual(completed.details.releaseUrls, [youtube]);
  assert.equal(completed.fileHash, registrationHash);
  assert.equal(
    (await api("registration", 200, { ...a, method: "POST", body: completion })).data.details.blockHash,
    completed.details.blockHash,
  );
  assert.equal(
    (await db.query("SELECT count(*) FROM registration_drafts WHERE file_hash = $1", [registrationHash])).rows[0].count,
    "0",
  );
  console.log(
    "PASS: private preparation, complete metadata, confirmed receipt matching, wrong wallet/hash/metadata rejection and idempotent finalization",
  );

  const concurrentHash = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  const original = { ...registrationBody, fileHash: concurrentHash };
  const alternate = { ...original, details: { ...original.details, basis: "Hồ sơ ở tab B" } };
  const preparedA = (await api("registration", 200, { ...a, method: "PUT", body: original })).data;
  assert.match(preparedA.preparationId ?? "", /^0x[0-9a-f]{64}$/);
  const preparedB = (await api("registration", 200, { ...a, method: "PUT", body: alternate })).data;
  const differentTitle = (
    await api("registration", 200, { ...a, method: "PUT", body: { ...original, title: "Tên ở tab C" } })
  ).data;
  assert.notEqual(preparedA.preparationId, preparedB.preparationId);
  assert.equal(
    (await api("registration", 200, { ...a, method: "PUT", body: original })).data.preparationId,
    preparedA.preparationId,
  );
  assert.equal(
    (await db.query("SELECT count(*) FROM registration_drafts WHERE file_hash = $1", [concurrentHash])).rows[0].count,
    "3",
  );
  const concurrentTx = await walletClient.writeContract({
    address,
    abi,
    functionName: "registerWork",
    args: [concurrentHash, original.title, original.description, 2],
  });
  await publicClient.waitForTransactionReceipt({ hash: concurrentTx });
  const concurrentCompletion = { fileHash: concurrentHash, txHash: concurrentTx };
  await api("registration", 409, { ...a, method: "POST", body: concurrentCompletion });
  await api("registration", 404, {
    ...a,
    method: "POST",
    body: { ...concurrentCompletion, preparationId: "0x" + "00".repeat(32) },
  });
  await api("registration", 409, {
    ...a,
    method: "POST",
    body: { ...concurrentCompletion, preparationId: differentTitle.preparationId },
  });
  const finalizedA = (
    await api("registration", 200, {
      ...a,
      method: "POST",
      body: { ...concurrentCompletion, preparationId: preparedA.preparationId },
    })
  ).data;
  assert.equal(finalizedA.details.basis, original.details.basis);
  const updatedBasis = "Chỉnh sửa sau khi hoàn tất";
  await api("work?hash=" + concurrentHash, 200, {
    ...a,
    method: "PUT",
    body: { ...original.details, basis: updatedBasis },
  });
  assert.equal(
    (
      await api("registration", 200, {
        ...a,
        method: "POST",
        body: { ...concurrentCompletion, preparationId: preparedB.preparationId },
      })
    ).data.details.basis,
    updatedBasis,
  );
  assert.equal(
    (await db.query("SELECT count(*) FROM registration_drafts WHERE file_hash = $1", [concurrentHash])).rows[0].count,
    "0",
  );

  const raceHash = ("0x" + randomBytes(32).toString("hex")) as `0x${string}`;
  const racePreparations = await Promise.all(
    [original, alternate].map(
      async body =>
        (await api("registration", 200, { ...a, method: "PUT", body: { ...body, fileHash: raceHash } })).data,
    ),
  );
  const raceTx = await walletClient.writeContract({
    address,
    abi,
    functionName: "registerWork",
    args: [raceHash, original.title, original.description, 2],
  });
  await publicClient.waitForTransactionReceipt({ hash: raceTx });
  const raceResults = await Promise.all(
    racePreparations.map(
      async prepared =>
        (
          await api("registration", 200, {
            ...a,
            method: "POST",
            body: {
              fileHash: raceHash,
              txHash: raceTx,
              preparationId: prepared.preparationId,
            },
          })
        ).data,
    ),
  );
  assert.equal(raceResults[0].details.basis, raceResults[1].details.basis);
  assert.ok([original.details.basis, alternate.details.basis].includes(raceResults[0].details.basis));
  console.log(
    "PASS: concurrent preparations stay separate, ambiguous recovery is blocked and completed dossiers remain intact",
  );

  const expiresAt = (await publicClient.getBlock()).timestamp + 3600n;
  async function grant() {
    const tx = await walletClient.writeContract({
      address,
      abi,
      functionName: "grantLicense",
      args: [fileHash, recipient.address, expiresAt],
    });
    await publicClient.waitForTransactionReceipt({ hash: tx });
    const id = await publicClient.readContract({
      address,
      abi,
      functionName: "latestLicenseId",
      args: [fileHash, recipient.address],
    });
    return { tx, id, path: "terms?tx=" + tx + "&id=" + id };
  }
  const first = await grant();
  assert.equal((await api(first.path, 200)).data.terms, null);
  const grantReceipt = await publicClient.getTransactionReceipt({ hash: first.tx });
  const pinnedPath = first.path + "&block=" + grantReceipt.blockHash;
  const evidencePath = pinnedPath + "&evidence=1";
  const version = { version: 3 };
  await api(first.path, 409, { ...a, method: "PUT", body: { version: 2 } });
  await api(first.path, 403, { ...b, method: "PUT", body: version });
  await api("terms?tx=" + grantWork + "&id=" + first.id, 404);
  await api(first.path + "&block=0x" + "00".repeat(32), 409, { ...a, method: "PUT", body: version });
  await api(pinnedPath, 200, { ...a, method: "PUT", body: version });
  const terms = (await api(first.path, 200)).data.terms;
  assert.equal(terms.termsHash, keccak256(stringToHex(terms.content)));
  const signature = await recipient.signMessage({ message: terms.message });
  await api(first.path, 403, { ...a, method: "POST", body: { signature } });
  const accepted = (await api(first.path, 200, { ...b, method: "POST", body: { signature } })).data.terms;
  assert.ok(accepted.acceptedAt);
  assert.equal(
    (await api(first.path, 200, { ...b, method: "POST", body: { signature } })).data.terms.acceptedAt,
    accepted.acceptedAt,
  );
  await api(workPath, 200, {
    ...a,
    method: "PUT",
    body: { ...details, releaseUrls: currentReleaseUrls, basis: "Cập nhật hồ sơ sau khi ký" },
  });
  assert.deepEqual((await api(first.path, 200)).data.terms, accepted);
  const history = (await api(historyPath, 200, a)).data.history;
  assert.deepEqual(
    history.map((row: { details: { basis: string } }) => row.details.basis),
    ["Cập nhật hồ sơ sau khi ký", details.basis, details.basis],
  );
  assert.deepEqual(history[0].details.releaseUrls, currentReleaseUrls);
  await api(evidencePath, 401);
  const evidence = (await api(evidencePath, 200, b)).data;
  assert.equal(evidence.grant.blockHash, grantReceipt.blockHash);
  assert.equal(evidence.terms.signature, signature);
  assert.equal(evidence.terms.signedMessage, terms.message);
  assert.equal(
    await publicClient.verifyMessage({ address: recipient.address, message: evidence.terms.signedMessage, signature }),
    true,
  );
  assert.deepEqual((await api("health", 200)).data, { blockchain: "ready", profiles: "ready" });

  const revoked = await walletClient.writeContract({ address, abi, functionName: "revokeLicense", args: [first.id] });
  await publicClient.waitForTransactionReceipt({ hash: revoked });
  const replacement = await grant();
  assert.notEqual(replacement.id, first.id);
  await api(replacement.path, 200, { ...a, method: "PUT", body: version });
  await api(replacement.path, 401, { ...b, method: "POST", body: { signature } });
  const nextTerms = (await api(replacement.path, 200)).data.terms;
  const nextSignature = await recipient.signMessage({ message: nextTerms.message });
  const revokedAgain = await walletClient.writeContract({
    address,
    abi,
    functionName: "revokeLicense",
    args: [replacement.id],
  });
  await publicClient.waitForTransactionReceipt({ hash: revokedAgain });
  await api(replacement.path, 409, { ...b, method: "POST", body: { signature: nextSignature } });
  assert.deepEqual((await api(first.path, 200)).data.terms, accepted);
  console.log(
    "PASS: mined grants, immutable snapshots, recipient signatures, revoke/reissue and cross-grant replay rejection",
  );

  const logout = await api("session", 200, { ...b, method: "DELETE" });
  const clearedSession = cookie(logout.cookies, "bqs-session");
  assert.equal((await api("session", 200, { cookie: clearedSession })).data.wallet, null);
  await api("profile", 401, { ...b, cookie: clearedSession });
  assert.equal((await api("session", 200, { cookie: a.cookie })).data.wallet, issuerAddress);
  console.log("PASS: logout clears the browser session without affecting another wallet session");
} finally {
  await db.end();
}
