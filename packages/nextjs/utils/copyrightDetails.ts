import { z } from "zod";

export const addressSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{40}$/)
  .transform(value => value.toLowerCase() as Address);
export const hashSchema = z
  .string()
  .regex(/^0x[0-9a-fA-F]{64}$/)
  .transform(value => value.toLowerCase() as Address);
export type Address = `0x${string}`;
export const preparationIdSchema = z.union([hashSchema, z.literal("legacy")]);
const short = z.string().trim().max(120);
const detail = z.string().trim().max(500);
const isoDate = z.iso.date();
const optionalDate = (label: string) =>
  z.string().refine(value => value === "" || isoDate.safeParse(value).success, {
    error: `${label} không hợp lệ. Nhập theo định dạng dd/mm/yyyy.`,
  });

export function vietnamCalendarToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export const MAX_RELEASE_URLS = 5;

export function normalizeReleaseUrl(input: string) {
  if (!input) return "";
  try {
    const url = new URL(input);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return;
    const path = url.pathname.split("/").filter(Boolean);
    if (["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"].includes(url.hostname)) {
      let id: string | null | undefined;
      if (url.hostname === "youtu.be" && path.length === 1) id = path[0];
      else if (url.hostname !== "youtu.be" && url.pathname === "/watch") id = url.searchParams.get("v");
      else if (url.hostname !== "youtu.be" && path.length === 2 && ["shorts", "live"].includes(path[0])) id = path[1];
      if (id && /^[A-Za-z0-9_-]{11}$/.test(id)) return "https://www.youtube.com/watch?v=" + id;
    }
    if (url.hostname === "open.spotify.com") {
      const parts = /^intl-[a-z]{2}$/i.test(path[0] ?? "") ? path.slice(1) : path;
      if (
        parts.length === 2 &&
        ["track", "album", "episode", "show", "playlist"].includes(parts[0]) &&
        /^[A-Za-z0-9]{22}$/.test(parts[1])
      ) {
        return "https://open.spotify.com/" + parts.join("/");
      }
    }
    if (
      ["soundcloud.com", "www.soundcloud.com"].includes(url.hostname) &&
      /^\/[a-z0-9_-]+\/[a-z0-9_-]+\/?$/i.test(url.pathname) &&
      ![...url.searchParams.keys()].some(key => /^(secret[-_]?token|token)$/i.test(key))
    ) {
      return "https://soundcloud.com/" + path.join("/");
    }
  } catch {
    return;
  }
}

export function releaseUrlLabel(url: string) {
  if (url.startsWith("https://www.youtube.com/")) return "Mở trên YouTube";
  if (url.startsWith("https://open.spotify.com/")) return "Nghe trên Spotify";
  return "Nghe trên SoundCloud";
}

export const profileSchema = z
  .strictObject({
    kind: z.enum(["person", "organization"]),
    name: short.min(1),
    role: short.min(1),
    organizationCode: short,
    website: z.union([z.literal(""), z.url({ protocol: /^https$/ })]).pipe(z.string().max(500)),
    authority: detail,
    isPublic: z.boolean(),
  })
  .refine(p => p.kind !== "organization" || p.authority.length > 0, { message: "Cần nhập căn cứ đại diện." });

export const categories = ["Logo / thiết kế", "Tài liệu", "Sáng tác âm nhạc", "Bản ghi", "Video / MV", "Khác"] as const;
const requiredPartyRoles = ["Người sáng tác", "Chủ sở hữu quyền"] as const;
export const partyRoles = [...requiredPartyRoles, "Đại diện / quản lý"] as const;

export const aiUsageValues = ["unspecified", "none", "assisted", "generated"] as const;
export type AiUsage = (typeof aiUsageValues)[number];
export const aiUsageLabels: Record<AiUsage, string> = {
  unspecified: "Chưa khai báo",
  none: "Không sử dụng AI (con người trực tiếp sáng tạo)",
  assisted: "Có sử dụng AI hỗ trợ (con người đóng góp sáng tạo chủ đạo)",
  generated: "Do AI tự động tạo ra (không phát sinh quyền tác giả)",
};

export const aiTrainingPolicyValues = [
  "unspecified",
  "disallow",
  "allow_with_permission",
  "allow_non_commercial",
] as const;
export type AiTrainingPolicy = (typeof aiTrainingPolicyValues)[number];
export const aiTrainingPolicyLabels: Record<AiTrainingPolicy, string> = {
  unspecified: "Chưa tuyên bố riêng",
  disallow: "Bảo lưu quyền — không cho phép dùng để huấn luyện AI (TDM opt-out)",
  allow_with_permission: "Chỉ cho phép huấn luyện AI khi có thỏa thuận riêng",
  allow_non_commercial: "Cho phép nghiên cứu / huấn luyện AI phi thương mại (ghi nguồn)",
};

const workDetailsFields = z.strictObject({
  category: z.enum(categories),
  language: z.string().trim().max(40),
  creationDate: optionalDate("Ngày hoàn thành / sáng tạo"),
  publicationDate: optionalDate("Ngày công bố"),
  parties: z
    .array(z.strictObject({ name: short.min(1), role: z.enum(partyRoles) }))
    .min(1)
    .max(12),
  basis: detail.min(1),
  certificate: detail,
  releaseUrls: z.array(z.string().trim().max(500)).max(MAX_RELEASE_URLS).optional(),
  experienceUrl: z.string().trim().max(500).optional(),
  aiUsage: z.enum(aiUsageValues).optional(),
  aiDisclosure: detail.optional(),
  aiTrainingPolicy: z.enum(aiTrainingPolicyValues).optional(),
});

export const workDetailsSchema = workDetailsFields
  .superRefine((details, ctx) => {
    const issue = (field: keyof typeof details, message: string) =>
      ctx.addIssue({ code: "custom", path: [field], message });
    const today = vietnamCalendarToday();
    if (!details.creationDate) issue("creationDate", "Nhập ngày hoàn thành / sáng tạo tác phẩm.");
    if (details.creationDate > today) issue("creationDate", "Ngày sáng tạo không được ở tương lai.");
    if (details.publicationDate > today) issue("publicationDate", "Ngày công bố không được ở tương lai.");
    if (details.publicationDate && details.publicationDate < details.creationDate)
      issue("publicationDate", "Ngày công bố phải từ ngày hoàn thành tác phẩm trở đi.");
    if (!requiredPartyRoles.every(role => details.parties.some(party => party.role === role)))
      issue("parties", "Khai đủ người sáng tác và chủ sở hữu quyền; có thể là cùng một người.");
    if (details.aiUsage === "assisted" && !details.aiDisclosure) {
      issue(
        "aiDisclosure",
        "Nêu công cụ AI đã dùng và đóng góp sáng tạo quyết định của con người (Điều 5a Nghị định 134/2026/NĐ-CP).",
      );
    }
  })
  .transform(({ releaseUrls, experienceUrl, aiUsage, aiDisclosure, aiTrainingPolicy, ...details }, ctx) => {
    const urls = new Set<string>();
    for (const [index, value] of (releaseUrls ?? (experienceUrl ? [experienceUrl] : [])).entries()) {
      if (!value) continue;
      const url = normalizeReleaseUrl(value);
      if (!url) {
        ctx.addIssue({
          code: "custom",
          path: ["releaseUrls", index],
          message: `Liên kết ${index + 1} cần là địa chỉ HTTPS trực tiếp của YouTube, Spotify hoặc bài công khai trên SoundCloud.`,
        });
        return z.NEVER;
      }
      urls.add(url);
    }
    const normalizedAiUsage = aiUsage ?? "unspecified";
    const normalizedAiDisclosure =
      normalizedAiUsage === "assisted" || normalizedAiUsage === "generated" ? (aiDisclosure ?? "") : "";
    return {
      ...details,
      releaseUrls: [...urls],
      aiUsage: normalizedAiUsage,
      aiDisclosure: normalizedAiDisclosure,
      aiTrainingPolicy: aiTrainingPolicy ?? "unspecified",
    };
  });

export type Profile = z.infer<typeof profileSchema>;
export type WorkDetails = z.infer<typeof workDetailsSchema>;

export const registrationSchema = z.strictObject({
  fileHash: hashSchema,
  title: z
    .string()
    .trim()
    .min(1, "Nhập tên tác phẩm.")
    .refine(value => new TextEncoder().encode(value).length <= 256, "Tên tác phẩm quá dài."),
  description: z
    .string()
    .trim()
    .min(1, "Nhập tóm tắt nội dung tác phẩm.")
    .refine(value => new TextEncoder().encode(value).length <= 2048, "Tóm tắt quá dài."),
  workType: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(3)]),
  details: workDetailsSchema,
  rightsConfirmed: z.literal(true, { error: "Cần xác nhận thẩm quyền và trách nhiệm kê khai." }),
  publicConfirmed: z.literal(true, { error: "Cần xác nhận phạm vi công khai thông tin." }),
});

export type Registration = z.infer<typeof registrationSchema>;
