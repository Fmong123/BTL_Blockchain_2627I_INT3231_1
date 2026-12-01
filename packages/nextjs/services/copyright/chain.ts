import { ApiError } from "./http";
import { BlockNotFoundError, createPublicClient, http, parseAbiItem, parseEventLogs, zeroAddress } from "viem";
import { copyrightAbi, copyrightChain, copyrightDeployment } from "~~/copyright.config";
import type { Address } from "~~/utils/copyrightDetails";
import { findRecentEvent } from "~~/utils/eventLogs";

export const chainId = copyrightChain.id;
const workRegistered = parseAbiItem(
  "event WorkRegistered(bytes32 indexed fileHash, address indexed registrant, uint256 registeredAt)",
);

export function registryAddress() {
  if (!copyrightDeployment) throw new ApiError(503, "Chưa cấu hình WorkRegistry trên " + copyrightChain.name + ".");
  return copyrightDeployment.address.toLowerCase() as Address;
}
export const client = createPublicClient({
  chain: copyrightChain,
  transport: http(process.env.COPYRIGHT_RPC_URL, { timeout: 3000, retryCount: 0 }),
});

async function checkedDeployment() {
  if (!copyrightDeployment) throw new ApiError(503, "Chưa cấu hình WorkRegistry trên " + copyrightChain.name + ".");
  if ((await client.getChainId()) !== chainId) throw new ApiError(503, "RPC của API không khớp mạng ứng dụng.");
  return {
    registry: registryAddress(),
    fromBlock: BigInt(copyrightDeployment.deployedOnBlock ?? 0),
  };
}

export async function registration(fileHash: Address) {
  const { registry, fromBlock } = await checkedDeployment();
  const head = await client.getBlockNumber({ cacheTime: 0 });
  if (head < fromBlock) throw new ApiError(404, "Chưa có giao dịch đăng ký tác phẩm.");
  const [registrant] = await client.readContract({
    address: registry,
    abi: copyrightAbi,
    functionName: "works",
    args: [fileHash],
    blockNumber: head,
  });
  if (registrant === zeroAddress) throw new ApiError(404, "Chưa có giao dịch đăng ký tác phẩm.");
  const event = await findRecentEvent(fromBlock, head, (from, to) => registrationLogs(registry, fileHash, from, to));
  if (!event) throw new ApiError(404, "Chưa có giao dịch đăng ký tác phẩm.");
  return {
    registrant: event.args.registrant.toLowerCase(),
    blockHash: event.blockHash,
    blockNumber: event.blockNumber,
    transactionHash: event.transactionHash,
    transactionIndex: event.transactionIndex,
    logIndex: event.logIndex,
  };
}

function registrationLogs(registry: Address, fileHash: Address, fromBlock: bigint, toBlock: bigint) {
  return client.getLogs({
    address: registry,
    event: workRegistered,
    args: { fileHash },
    fromBlock,
    toBlock,
    strict: true,
  });
}

export function registrationLookup() {
  const blocks = new Map<Address, ReturnType<typeof client.getBlock>>();
  const registrants = new Map<string, Promise<string | null>>();
  let deployment: ReturnType<typeof checkedDeployment> | undefined;
  async function lookup(fileHash: Address, blockHash: Address) {
    const { registry, fromBlock } = await (deployment ??= checkedDeployment());
    let blockRequest = blocks.get(blockHash);
    if (!blockRequest) {
      blockRequest = client.getBlock({ blockHash });
      blocks.set(blockHash, blockRequest);
    }
    const block = await blockRequest.catch(error => {
      if (error instanceof BlockNotFoundError) return null;
      throw error;
    });
    if (!block || block.number === null || block.number < fromBlock) return null;
    // A log from the canonical range must still have the stored block hash after a reorg.
    const logs = await registrationLogs(registry, fileHash, block.number, block.number);
    return logs.find(log => log.blockHash === blockHash)?.args.registrant.toLowerCase() ?? null;
  }
  return ({ fileHash, blockHash }: { fileHash: Address; blockHash: Address }) => {
    const key = fileHash + blockHash;
    let registrant = registrants.get(key);
    if (!registrant) {
      registrant = lookup(fileHash, blockHash);
      registrants.set(key, registrant);
    }
    return registrant;
  };
}

export async function checkCanonicalBlock({ blockHash, blockNumber }: { blockHash: Address; blockNumber: bigint }) {
  const block = await client.getBlock({ blockNumber }).catch(error => {
    if (error instanceof BlockNotFoundError) return null;
    throw error;
  });
  if (block?.hash !== blockHash) throw new ApiError(409, "Block giao dịch đã thay đổi. Hãy đối chiếu lại trên ví.");
}

export async function confirmedGrant(grantHash: Address, licenseId?: string) {
  const { registry } = await checkedDeployment();
  const receipt = await client.getTransactionReceipt({ hash: grantHash }).catch(error => {
    if (error.name === "TransactionReceiptNotFoundError")
      throw new ApiError(404, "Chưa tìm thấy giao dịch cấp giấy phép đã xác nhận.");
    throw error;
  });
  if (receipt.status !== "success") throw new ApiError(404, "Giao dịch cấp giấy phép không thành công.");
  const events = parseEventLogs({
    abi: copyrightAbi,
    eventName: "LicenseGranted",
    logs: receipt.logs.filter(log => log.address.toLowerCase() === registry),
    strict: true,
  });
  const event = licenseId
    ? events.find(log => log.args.licenseId.toString() === licenseId)
    : events.length === 1
      ? events[0]
      : undefined;
  if (!event) throw new ApiError(404, "Giao dịch không chứa giấy phép này.");
  await checkCanonicalBlock(receipt);
  return {
    chainId,
    contract: registry,
    grantHash,
    blockHash: receipt.blockHash,
    licenseId: event.args.licenseId.toString(),
    fileHash: event.args.fileHash,
    licensor: event.args.licensor.toLowerCase(),
    licensee: event.args.licensee.toLowerCase(),
    expiresAt: event.args.expiresAt.toString(),
  };
}

export async function isActiveLicense(licenseId: string) {
  const { registry } = await checkedDeployment();
  return client.readContract({
    address: registry,
    abi: copyrightAbi,
    functionName: "isLicenseValid",
    args: [BigInt(licenseId)],
  });
}
