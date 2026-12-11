"use client";

import { useId, useRef } from "react";
import { CalendarDaysIcon, PlusIcon, TrashIcon } from "@heroicons/react/24/outline";
import { Notice } from "~~/components/copyright/Notice";
import {
  MAX_RELEASE_URLS,
  aiTrainingPolicyLabels,
  aiTrainingPolicyValues,
  aiUsageLabels,
  aiUsageValues,
  categories,
  partyRoles,
  releaseUrlLabel,
  vietnamCalendarToday,
} from "~~/utils/copyrightDetails";
import type { AiTrainingPolicy, AiUsage, WorkDetails } from "~~/utils/copyrightDetails";

function WorkDateField({
  label,
  value,
  min,
  max,
  required,
  onChange,
}: {
  label: string;
  value: string;
  min?: string;
  max: string;
  required?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const isoPattern = /^(\d{4})-(\d{2})-(\d{2})$/;
  const earliest = min && isoPattern.test(min) ? min : undefined;
  const pickerValue = isoPattern.test(value) && value <= max && (!earliest || value >= earliest) ? value : "";

  return (
    <div>
      <label className="label" htmlFor={id}>
        {label}{" "}
        {required ? <span className="text-error">*</span> : <span className="bqs-optional">(nếu đã công bố)</span>}
      </label>
      <div className="relative">
        <input
          id={id}
          ref={input}
          className="input input-bordered w-full pr-14"
          required={required}
          autoComplete="off"
          placeholder="dd/mm/yyyy"
          maxLength={10}
          value={value.replace(isoPattern, "$3/$2/$1")}
          onChange={event => onChange(event.target.value.replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1"))}
        />
        <input
          ref={picker}
          aria-hidden="true"
          tabIndex={-1}
          type="date"
          className="pointer-events-none absolute inset-0 size-full opacity-0"
          min={earliest}
          max={max}
          value={pickerValue}
          onChange={event => onChange(event.target.value)}
        />
        <button
          type="button"
          className="btn btn-ghost btn-sm absolute inset-y-0 right-1 my-auto"
          aria-label={`Mở lịch chọn ${label.toLowerCase()}`}
          onClick={() => {
            try {
              if (picker.current?.showPicker) {
                picker.current.showPicker();
                return;
              }
            } catch {
              // Some browsers or embedded views limit access to the native picker.
            }
            input.current?.focus();
          }}
        >
          <CalendarDaysIcon className="size-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export function emptyWorkDetails(): WorkDetails {
  return {
    category: "Tài liệu",
    language: "",
    creationDate: "",
    publicationDate: "",
    basis: "",
    certificate: "",
    releaseUrls: [],
    aiUsage: "none",
    aiDisclosure: "",
    aiTrainingPolicy: "disallow",
    parties: [
      { name: "", role: "Người sáng tác" },
      { name: "", role: "Chủ sở hữu quyền" },
    ],
  };
}

export function WorkDetailsFields({ value, onChange }: { value: WorkDetails; onChange: (value: WorkDetails) => void }) {
  const set = <K extends keyof WorkDetails>(key: K, next: WorkDetails[K]) => onChange({ ...value, [key]: next });
  const today = vietnamCalendarToday();
  const languageOptions = useId();
  const releaseUrls = value.releaseUrls.length ? value.releaseUrls : [""];
  return (
    <div className="space-y-6">
      <div className="bqs-field-grid">
        <label>
          <span className="label">
            Nhóm nội dung <span className="text-error">*</span>
          </span>
          <select
            className="select select-bordered w-full"
            value={value.category}
            onChange={event => set("category", event.target.value as WorkDetails["category"])}
          >
            {categories.map(category => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
        <label>
          <span className="label">
            Ngôn ngữ tác phẩm <span className="bqs-optional">(nếu có)</span>
          </span>
          <input
            className="input input-bordered w-full"
            value={value.language}
            maxLength={40}
            placeholder="Ví dụ: Tiếng Việt"
            list={languageOptions}
            onChange={event => set("language", event.target.value)}
          />
          <datalist id={languageOptions}>
            <option value="Tiếng Việt" />
            <option value="Tiếng Anh" />
          </datalist>
        </label>
        <WorkDateField
          label="Ngày hoàn thành / sáng tạo"
          required
          max={today}
          value={value.creationDate}
          onChange={date => set("creationDate", date)}
        />
        <WorkDateField
          label="Ngày công bố"
          min={value.creationDate}
          max={today}
          value={value.publicationDate}
          onChange={date => set("publicationDate", date)}
        />
      </div>
      <div className="bqs-inset-panel">
        <h3>Tác giả, chủ sở hữu và đại diện</h3>
        <p className="bqs-help">
          Khai riêng người sáng tác và chủ sở hữu quyền. Nếu là cùng một người, nhập tên ở cả hai vai trò. Thêm từng
          đồng tác giả / đồng chủ sở hữu nếu có. Chỉ khai con người trực tiếp sáng tạo; không ghi tên hệ thống hoặc công
          cụ AI làm tác giả.
        </p>
        <div className="space-y-3">
          {value.parties.map((party, index) => (
            <div className="bqs-party-row" key={index}>
              <label>
                <span className="label">
                  Tên bên {index + 1} <span className="text-error">*</span>
                </span>
                <input
                  required
                  maxLength={120}
                  className="input input-bordered w-full"
                  value={party.name}
                  onChange={event =>
                    set(
                      "parties",
                      value.parties.map((row, i) => (i === index ? { ...row, name: event.target.value } : row)),
                    )
                  }
                />
              </label>
              <label>
                <span className="label">Vai trò</span>
                <select
                  className="select select-bordered w-full"
                  value={party.role}
                  onChange={event =>
                    set(
                      "parties",
                      value.parties.map((row, i) =>
                        i === index ? { ...row, role: event.target.value as typeof party.role } : row,
                      ),
                    )
                  }
                >
                  {partyRoles.map(role => (
                    <option key={role}>{role}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-label={`Xóa bên ${index + 1}`}
                disabled={value.parties.length === 1}
                onClick={() =>
                  set(
                    "parties",
                    value.parties.filter((_, i) => i !== index),
                  )
                }
              >
                <TrashIcon className="h-4 w-4" aria-hidden="true" />
                <span className="sm:sr-only">Xóa</span>
              </button>
            </div>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-outline btn-sm mt-4"
          disabled={value.parties.length >= 12}
          onClick={() => set("parties", [...value.parties, { name: "", role: "Người sáng tác" }])}
        >
          <PlusIcon className="h-4 w-4" aria-hidden="true" />
          Thêm bên liên quan
        </button>
      </div>
      <label className="block">
        <span className="label">
          Căn cứ sở hữu / đại diện <span className="text-error">*</span>
        </span>
        <textarea
          required
          maxLength={500}
          className="textarea textarea-bordered w-full min-h-28"
          value={value.basis}
          onChange={event => set("basis", event.target.value)}
          placeholder="Ví dụ: tự sáng tạo và sở hữu; hợp đồng giao việc / chuyển giao số…; văn bản ủy quyền số…"
        />
        <span className="bqs-help block">
          Nêu tóm tắt căn cứ và tham chiếu tài liệu. Nếu có đồng tác giả, đồng chủ sở hữu hoặc dùng tác phẩm gốc để làm
          phái sinh, ghi căn cứ đồng ý / cho phép tương ứng. Không nhập CCCD, địa chỉ riêng hay toàn văn giấy tờ.
        </span>
      </label>
      <div className="bqs-field-grid">
        <label>
          <span className="label">
            Chứng nhận đã có <span className="bqs-optional">(nếu có)</span>
          </span>
          <input
            className="input input-bordered w-full"
            maxLength={500}
            value={value.certificate}
            onChange={event => set("certificate", event.target.value)}
            placeholder="Số, ngày và cơ quan cấp; thông tin tự khai"
          />
        </label>
        <fieldset className="min-w-0">
          <legend className="label">
            Link phát hành <span className="bqs-optional">(nếu có)</span>
          </legend>
          <div className="space-y-2">
            {releaseUrls.map((url, index) => (
              <div key={index} className="flex items-center gap-2">
                <input
                  type="url"
                  className="input input-bordered w-full min-w-0"
                  aria-label={`Link phát hành ${index + 1}`}
                  maxLength={500}
                  value={url}
                  onChange={event =>
                    set(
                      "releaseUrls",
                      releaseUrls.map((entry, i) => (i === index ? event.target.value : entry)),
                    )
                  }
                  placeholder="https://…"
                />
                {(url || releaseUrls.length > 1) && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm shrink-0"
                    aria-label={`Xóa link phát hành ${index + 1}`}
                    onClick={() =>
                      set(
                        "releaseUrls",
                        releaseUrls.filter((_, i) => i !== index),
                      )
                    }
                  >
                    <TrashIcon aria-hidden="true" className="size-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
          <p className="bqs-help mt-2">
            Dùng link công khai của YouTube, Spotify hoặc địa chỉ bài trên soundcloud.com.
          </p>
          <button
            type="button"
            className="btn btn-outline btn-sm mt-2"
            disabled={releaseUrls.length >= MAX_RELEASE_URLS}
            onClick={() => set("releaseUrls", [...releaseUrls, ""])}
          >
            <PlusIcon aria-hidden="true" className="size-4" />
            Thêm link
          </button>
        </fieldset>
      </div>
      <div className="bqs-inset-panel space-y-4">
        <h3>Minh bạch AI và quyền bảo lưu huấn luyện AI</h3>
        <p className="bqs-help">
          Theo Luật SHTT sửa đổi (131/2025/QH15) và Điều 5a Nghị định 134/2026/NĐ-CP, AI không phải tác giả; tác phẩm có
          sự hỗ trợ của AI chỉ được xem xét bảo hộ phần đóng góp sáng tạo đáng kể, mang tính quyết định của con người.
        </p>
        <div className="bqs-field-grid">
          <label>
            <span className="label">Mức độ sử dụng AI</span>
            <select
              className="select select-bordered w-full"
              value={value.aiUsage}
              onChange={event => {
                const next = event.target.value as AiUsage;
                onChange({
                  ...value,
                  aiUsage: next,
                  aiDisclosure: next === "assisted" || next === "generated" ? value.aiDisclosure : "",
                });
              }}
            >
              {aiUsageValues.map(option => (
                <option key={option} value={option}>
                  {aiUsageLabels[option]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="label">Chính sách huấn luyện AI (TDM)</span>
            <select
              className="select select-bordered w-full"
              value={value.aiTrainingPolicy}
              onChange={event => set("aiTrainingPolicy", event.target.value as AiTrainingPolicy)}
            >
              {aiTrainingPolicyValues.map(option => (
                <option key={option} value={option}>
                  {aiTrainingPolicyLabels[option]}
                </option>
              ))}
            </select>
          </label>
        </div>
        {value.aiUsage === "generated" && (
          <Notice tone="warning" title="Lưu ý pháp lý về nội dung do AI tự động tạo ra">
            Sản phẩm do hệ thống AI hoàn toàn tự động tạo ra, không có đóng góp sáng tạo đáng kể và mang tính quyết định
            của con người, không phát sinh quyền tác giả theo Điều 5a Nghị định 134/2026/NĐ-CP. Việc ghi nhận tại đây
            chỉ tạo dấu vết kỹ thuật về tệp và thời điểm.
          </Notice>
        )}
        {(value.aiUsage === "assisted" || value.aiUsage === "generated") && (
          <label className="block">
            <span className="label">
              {value.aiUsage === "assisted" ? (
                <>
                  Đóng góp sáng tạo của con người &amp; công cụ AI <span className="text-error">*</span>
                </>
              ) : (
                <>
                  Công cụ AI và ngữ cảnh tạo tệp <span className="bqs-optional">(nếu có)</span>
                </>
              )}
            </span>
            <textarea
              required={value.aiUsage === "assisted"}
              maxLength={500}
              className="textarea textarea-bordered w-full min-h-24"
              value={value.aiDisclosure}
              onChange={event => set("aiDisclosure", event.target.value)}
              placeholder={
                value.aiUsage === "assisted"
                  ? "Ví dụ: ý tưởng/bố cục gốc do tác giả xây dựng; dùng công cụ AI hỗ trợ tạo bản nháp, sau đó con người trực tiếp chọn lọc, chỉnh sửa và hậu kỳ…"
                  : "Ví dụ: tên mô hình/công cụ AI và mục đích lưu dấu vết tệp…"
              }
            />
            <span className="bqs-help block">
              Ghi rõ vai trò điều khiển, lựa chọn, biên tập/hậu kỳ của con người và bảo đảm dữ liệu đầu vào không xâm
              phạm quyền sở hữu trí tuệ của bên thứ ba.
            </span>
          </label>
        )}
      </div>
      <p className="bqs-help">
        Các thông tin hồ sơ này sẽ được công khai và được ghi nhãn tự khai, chưa được cơ quan có thẩm quyền đối chiếu.
      </p>
    </div>
  );
}

export function WorkDetailsSummary({ details }: { details: WorkDetails }) {
  return (
    <dl className="bqs-info-grid">
      <div>
        <dt>Nhóm nội dung</dt>
        <dd>{details.category}</dd>
      </div>
      <div>
        <dt>Ngôn ngữ</dt>
        <dd>{details.language || "Không khai"}</dd>
      </div>
      <div>
        <dt>Ngày hoàn thành / sáng tạo</dt>
        <dd>{details.creationDate ? details.creationDate.split("-").reverse().join("/") : "Chưa khai"}</dd>
      </div>
      <div>
        <dt>Ngày công bố</dt>
        <dd>
          {details.publicationDate ? details.publicationDate.split("-").reverse().join("/") : "Chưa khai ngày công bố"}
        </dd>
      </div>
      <div className="bqs-span-all">
        <dt>Các bên và vai trò</dt>
        <dd>
          <ul className="bqs-party-list">
            {details.parties.map((party, i) => (
              <li key={i}>
                <strong>{party.name}</strong>
                <span>{party.role}</span>
              </li>
            ))}
          </ul>
        </dd>
      </div>
      <div className="bqs-span-all">
        <dt>Căn cứ sở hữu / đại diện</dt>
        <dd className="whitespace-pre-wrap">{details.basis}</dd>
      </div>
      {details.certificate && (
        <div className="bqs-span-all">
          <dt>Chứng nhận tự khai · chưa đối chiếu</dt>
          <dd>{details.certificate}</dd>
        </div>
      )}
      {details.releaseUrls.length > 0 && (
        <div className="bqs-span-all">
          <dt>Link phát hành do người đăng ký cung cấp</dt>
          <dd>
            <ReleaseLinks urls={details.releaseUrls} />
          </dd>
        </div>
      )}
      <div>
        <dt>Mức độ sử dụng AI · tự khai</dt>
        <dd>{aiUsageLabels[details.aiUsage]}</dd>
      </div>
      <div>
        <dt>Chính sách huấn luyện AI (TDM) · tự khai</dt>
        <dd>{aiTrainingPolicyLabels[details.aiTrainingPolicy]}</dd>
      </div>
      {details.aiDisclosure && (
        <div className="bqs-span-all">
          <dt>Khai báo công cụ AI &amp; đóng góp của con người</dt>
          <dd className="whitespace-pre-wrap">{details.aiDisclosure}</dd>
        </div>
      )}
    </dl>
  );
}

export function ReleaseLinks({ urls }: { urls: string[] }) {
  return (
    <ul className="flex flex-wrap gap-2">
      {urls.map(url => (
        <li key={url}>
          <a className="btn btn-outline btn-sm" href={url} target="_blank" rel="noopener noreferrer">
            {releaseUrlLabel(url)}
          </a>
        </li>
      ))}
    </ul>
  );
}
