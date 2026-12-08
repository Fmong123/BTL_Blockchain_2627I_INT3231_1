import { z } from "zod";
import type { Address } from "~~/utils/copyrightDetails";
import type { WorkType } from "~~/utils/workFiles";

export const MAX_GROUP_VERSIONS = 12;
export const MAX_WORK_CREDITS = 20;

export const displayText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[^\p{C}\p{Zl}\p{Zp}]+$/u, "Nhập văn bản trên một dòng.");

export type WorkGroup = {
  id: string;
  owner: string;
  title: string;
  versions: { fileHash: Address; title: string; workType: WorkType; releaseUrls: string[] }[];
};

export type PublicWorkCredit = {
  id: string;
  name: string;
  role: string;
  confirmedAt: string | null;
  signer: Address | null;
};

export type WorkCreditInvitation = {
  id: string;
  fileHash: Address;
  title?: string;
  name: string;
  role: string;
  message: string;
  confirmedAt: string | null;
};

type CreditMessageFields = {
  origin: string;
  chainId: number;
  contract: string;
  fileHash: string;
  blockHash: string;
  transactionHash: string;
  inviter: string;
  recipient: string;
  id: string;
  title: string;
  name: string;
  role: string;
};

export function creditMessage(fields: CreditMessageFields) {
  return [
    "Bản Quyền Số · Xác nhận vai trò v1",
    "Tôi xác nhận vai trò của mình đối với tệp được ghi bên dưới. Chữ ký này không cấp giấy phép.",
    "",
    `Ứng dụng: ${fields.origin}`,
    `Mạng: ${fields.chainId}`,
    `WorkRegistry: ${fields.contract}`,
    `Mã lời mời: ${fields.id}`,
    `Tác phẩm: ${JSON.stringify(fields.title)}`,
    `SHA-256: ${fields.fileHash}`,
    `Giao dịch đăng ký: ${fields.transactionHash}`,
    `Block đăng ký: ${fields.blockHash}`,
    `Ví mời: ${fields.inviter}`,
    `Ví xác nhận: ${fields.recipient}`,
    `Tên hiển thị: ${fields.name}`,
    `Vai trò: ${fields.role}`,
  ].join("\n");
}
