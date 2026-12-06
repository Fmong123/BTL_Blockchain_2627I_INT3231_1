import { z } from "zod";
import { hashSchema } from "~~/utils/copyrightDetails";

export const originKinds = {
  remix: "Phối lại",
  edit: "Biên tập",
  recording: "Dùng bản thu",
  adaptation: "Chuyển thể",
} as const;
export const originProposal = z.strictObject({
  sourceHash: hashSchema,
  targetHash: hashSchema,
  kind: z.enum(["remix", "edit", "recording", "adaptation"]),
});
export type OriginProposal = z.infer<typeof originProposal>;
export type WorkOrigin = OriginProposal & {
  id: string;
  sourceTitle: string;
  targetTitle: string;
  sourceWallet: string;
  targetWallet: string;
  confirmedAt: string | null;
  approvalMessage?: string;
};

export function originMessage(
  input: OriginProposal & {
    origin: string;
    chainId: number;
    contract: string;
    source: { blockHash: string; transactionHash: string; registrant: string; title: string };
    target: { blockHash: string; transactionHash: string; registrant: string; title: string };
  },
) {
  const { source, target } = input;
  return [
    "Bản Quyền Số · Đề xuất nguồn gốc phiên bản v1",
    "Tôi xác nhận mối liên hệ giữa hai phiên bản. Chữ ký này không cấp giấy phép.",
    "",
    `Ứng dụng: ${input.origin}`,
    `Mạng: ${input.chainId}`,
    `WorkRegistry: ${input.contract}`,
    `Quan hệ: ${originKinds[input.kind]}`,
    `Nguồn: ${JSON.stringify(source.title)}`,
    `SHA-256 nguồn: ${input.sourceHash}`,
    `Ví nguồn: ${source.registrant}`,
    `Block nguồn: ${source.blockHash}`,
    `Giao dịch nguồn: ${source.transactionHash}`,
    `Bản phát triển: ${JSON.stringify(target.title)}`,
    `SHA-256 bản phát triển: ${input.targetHash}`,
    `Ví bản phát triển: ${target.registrant}`,
    `Block bản phát triển: ${target.blockHash}`,
    `Giao dịch bản phát triển: ${target.transactionHash}`,
  ].join("\n");
}

export function originApproval(id: string, message: string) {
  return [
    "Bản Quyền Số · Xác nhận nguồn gốc phiên bản v1",
    `Mã quan hệ: ${id}`,
    "Tôi là ví đăng ký bản nguồn và đồng ý công khai mối liên hệ dưới đây. Chữ ký này không cấp giấy phép.",
    "",
    message,
  ].join("\n");
}

export function precedes(
  source: { blockNumber: bigint; logIndex: number },
  target: { blockNumber: bigint; logIndex: number },
) {
  return (
    source.blockNumber < target.blockNumber ||
    (source.blockNumber === target.blockNumber && source.logIndex < target.logIndex)
  );
}
