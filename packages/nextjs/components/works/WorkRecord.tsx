"use client";

import { useEffect, useRef } from "react";
import { Address } from "@scaffold-ui/components";
import { zeroAddress } from "viem";
import { WorkDetailsPanel } from "~~/components/copyright/WorkDetailsPanel";
import { WorkLicenses } from "~~/components/licenses/WorkLicenses";
import { WorkDraftSeal } from "~~/components/works/DraftSeals";
import { WORK_CATEGORIES, WorkArt } from "~~/components/works/WorkArt";
import { WorkCreditsPanel } from "~~/components/works/WorkCredits";
import { WorkGroupPanel } from "~~/components/works/WorkGroups";
import { WorkHash } from "~~/components/works/WorkHash";
import { WorkOriginPanel } from "~~/components/works/WorkOrigins";
import { WorkSharePanel } from "~~/components/works/WorkSharePanel";
import { copyrightChain } from "~~/copyright.config";
import { useDeployedContractInfo, useScaffoldReadContract } from "~~/hooks/scaffold-eth";
import { isWorkType } from "~~/utils/workFiles";

export function WorkRecord({ fileHash, headingLevel = 2 }: { fileHash: `0x${string}`; headingLevel?: 1 | 2 }) {
  const Heading = headingLevel === 1 ? "h1" : "h2";
  const { data: contract, isLoading: isContractLoading } = useDeployedContractInfo({
    contractName: "WorkRegistry",
    chainId: copyrightChain.id,
  });
  const { data: work, error } = useScaffoldReadContract({
    contractName: "WorkRegistry",
    functionName: "works",
    args: [fileHash],
    chainId: copyrightChain.id,
    query: { retry: false },
  });
  const licenseSection = useRef<HTMLDivElement>(null);
  const hasWork = Boolean(work && work[0] !== zeroAddress);
  useEffect(() => {
    if (hasWork && window.location.hash === "#giay-phep") {
      licenseSection.current?.scrollIntoView({ block: "start" });
    }
  }, [fileHash, hasWork]);
  if (error || (!isContractLoading && !contract))
    return (
      <div role="alert" className="alert alert-error flex flex-wrap">
        <Heading className="sr-only">Không đọc được tác phẩm</Heading>
        <span>Không đọc được blockchain. Kiểm tra kết nối mạng và cấu hình contract theo README.</span>
        <button type="button" className="btn btn-sm" onClick={() => window.location.reload()}>
          Thử lại
        </button>
      </div>
    );
  if (!work)
    return (
      <>
        <Heading className="sr-only">Chi tiết tác phẩm</Heading>
        <p role="status">Đang tra cứu bản ghi trên blockchain…</p>
      </>
    );
  if (work[0] === zeroAddress)
    return (
      <div role="status" className="alert alert-info text-base-content">
        <Heading className="sr-only">Chưa tìm thấy tác phẩm</Heading>
        <div>
          <p className="m-0 font-semibold">Chưa tìm thấy bản ghi đăng ký</p>
          <p className="mb-0 text-sm">
            Hash này chưa có trong hệ thống hiện tại. File đã chỉnh sửa hoặc đổi định dạng có thể có hash khác.
          </p>
        </div>
      </div>
    );
  const workType = work[4];
  if (!isWorkType(workType))
    return (
      <div role="alert" className="alert alert-error">
        <Heading>Loại tác phẩm không được hỗ trợ</Heading>
      </div>
    );
  return (
    <>
      <section className="bqs-work-detail card border border-base-300 bg-base-100" aria-label="Kết quả xác minh">
        <WorkArt workType={workType} title={work[2]} />
        <div className="min-w-0">
          <div className="bqs-work-category">{WORK_CATEGORIES[workType]}</div>
          <Heading className="break-words">{work[2]}</Heading>
          {work[3] && <p className="bqs-work-description">{work[3]}</p>}
          <dl className="bqs-work-data">
            <dt>Ví đăng ký</dt>
            <dd>
              <Address address={work[0]} chain={copyrightChain} size="base" onlyEnsOrAddress />
            </dd>
            <dt>Ngày ghi nhận</dt>
            <dd>{new Date(Number(work[1]) * 1000).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</dd>
            <dt>Hash SHA-256</dt>
            <dd>
              <WorkHash fileHash={fileHash} />
            </dd>
          </dl>
          <span role="status" className="badge badge-success mt-4">
            Đã có bản ghi đăng ký
          </span>
        </div>
      </section>
      <WorkSharePanel fileHash={fileHash} />
      <WorkGroupPanel key={`group:${fileHash}`} fileHash={fileHash} title={work[2]} registrant={work[0]} />
      <WorkDetailsPanel key={fileHash} fileHash={fileHash} registrant={work[0]} />
      <WorkDraftSeal key={`seal:${fileHash}`} fileHash={fileHash} registrant={work[0]} />
      <WorkOriginPanel key={`origins:${fileHash}`} hash={fileHash} registrant={work[0]} />
      <WorkCreditsPanel key={`credits:${fileHash}`} fileHash={fileHash} registrant={work[0]} />
      <div ref={licenseSection} id="giay-phep" className="scroll-mt-24">
        <WorkLicenses fileHash={fileHash} registrant={work[0]} />
      </div>
    </>
  );
}
