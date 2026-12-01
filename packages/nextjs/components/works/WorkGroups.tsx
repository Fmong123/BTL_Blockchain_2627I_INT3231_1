"use client";

import { useState } from "react";
import type { SubmitEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RectangleStackIcon } from "@heroicons/react/24/outline";
import { PageHeader } from "~~/components/PageHeader";
import { InfoSection } from "~~/components/copyright/InfoSection";
import { Notice } from "~~/components/copyright/Notice";
import { WalletSession, copyrightApi, useWalletSession } from "~~/components/copyright/WalletSession";
import { ReleaseLinks } from "~~/components/copyright/WorkDetailsFields";
import { WorkOriginPanel } from "~~/components/works/WorkOrigins";
import { ShareLinkPanel } from "~~/components/works/WorkSharePanel";
import { useRegisteredWorks } from "~~/hooks/works/useRegisteredWorks";
import { verificationPath, workGroupPath } from "~~/utils/shareLinks";
import { MAX_GROUP_VERSIONS } from "~~/utils/workCollaboration";
import type { WorkGroup } from "~~/utils/workCollaboration";
import { WORK_TYPE_LABELS } from "~~/utils/workFiles";

const groupKey = ["copyright", "work-groups"];

export function WorkGroupPanel({
  fileHash,
  title,
  registrant,
}: {
  fileHash: string;
  title: string;
  registrant: string;
}) {
  const { wallet, signedIn } = useWalletSession();
  const owner = wallet === registrant.toLowerCase();
  const [editing, setEditing] = useState(false);
  const group = useQuery({
    queryKey: [...groupKey, "hash", fileHash],
    queryFn: () => copyrightApi<{ group: WorkGroup | null }>("groups?hash=" + fileHash),
    retry: false,
  });
  if (!owner && !group.data?.group) return null;

  return (
    <InfoSection className="mt-6" title="Hồ sơ phiên bản" icon={<RectangleStackIcon />}>
      {group.isPending && <p role="status">Đang tìm hồ sơ phiên bản…</p>}
      {group.error && (
        <Notice tone="error" role="alert">
          {group.error.message}
        </Notice>
      )}
      {group.data?.group && (
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 break-words">
            {group.data.group.title} · {group.data.group.versions.length} phiên bản
          </p>
          <Link className="btn btn-outline btn-sm" href={workGroupPath(group.data.group.id)}>
            Mở hồ sơ phiên bản
          </Link>
        </div>
      )}
      {owner &&
        group.isSuccess &&
        !group.data.group &&
        (editing ? (
          signedIn && wallet ? (
            <CreateGroupForm key={wallet} fileHash={fileHash} title={title} wallet={wallet} />
          ) : (
            <WalletSession />
          )
        ) : (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
            Tạo hồ sơ phiên bản
          </button>
        ))}
    </InfoSection>
  );
}

function CreateGroupForm({ fileHash, title, wallet }: { fileHash: string; title: string; wallet: string }) {
  const [name, setName] = useState(title.slice(0, 120));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const router = useRouter();
  const queryClient = useQueryClient();
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await copyrightApi<{ id: string }>("groups", "POST", { fileHash, title: name }, wallet);
      void queryClient.invalidateQueries({ queryKey: groupKey });
      router.push(workGroupPath(result.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa tạo được hồ sơ.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="bqs-form space-y-3" onSubmit={submit}>
      <label className="block">
        <span className="label">Tên hồ sơ chung</span>
        <input
          className="input input-bordered w-full"
          required
          maxLength={120}
          value={name}
          onChange={event => setName(event.target.value)}
        />
      </label>
      <p className="bqs-help">Tệp này sẽ là phiên bản đầu tiên. Bạn có thể thêm các tệp đã đăng ký bằng cùng ví.</p>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !name.trim()}>
        {busy ? "Đang tạo…" : "Tạo hồ sơ"}
      </button>
    </form>
  );
}

export function WorkGroupScreen({ id }: { id: string }) {
  const query = useQuery({
    queryKey: [...groupKey, "id", id],
    queryFn: () => copyrightApi<{ group: WorkGroup }>("groups?id=" + id),
    retry: false,
  });
  const { wallet, signedIn } = useWalletSession();
  const [editing, setEditing] = useState(false);
  const group = query.data?.group;
  return (
    <div className="bqs-page">
      <PageHeader
        title={group?.title ?? "Hồ sơ phiên bản"}
        description={group ? "Mỗi phiên bản có mã SHA-256 và giấy phép sử dụng riêng." : undefined}
        backHref="/works"
        backLabel="Tác phẩm"
      />
      {query.isPending && <p role="status">Đang tải hồ sơ phiên bản…</p>}
      {query.error && (
        <Notice tone="error" role="alert">
          {query.error.message}
        </Notice>
      )}
      {group && (
        <>
          <ul className="grid gap-4 sm:grid-cols-2" aria-label="Danh sách phiên bản">
            {group.versions.map((version, index) => (
              <li className="card min-w-0 border border-base-300 bg-base-100" key={version.fileHash}>
                <div className="card-body p-5">
                  <p className="m-0 text-sm">
                    {WORK_TYPE_LABELS[version.workType]}
                    {index === 0 && " · Phiên bản đầu tiên"}
                  </p>
                  <h2 className="card-title break-all">{version.title}</h2>
                  <code className="break-all text-xs">{version.fileHash}</code>
                  {version.releaseUrls.length > 0 && <ReleaseLinks urls={version.releaseUrls} />}
                  <div className="card-actions mt-2">
                    <Link className="btn btn-outline btn-sm" href={verificationPath(version.fileHash)}>
                      Xem bản ghi
                    </Link>
                    <Link className="btn btn-outline btn-sm" href={verificationPath(version.fileHash) + "#giay-phep"}>
                      Giấy phép của phiên bản
                    </Link>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <WorkOriginPanel key={id} group={id} />
          <ShareLinkPanel
            path={workGroupPath(id)}
            title="Chia sẻ QR hồ sơ phiên bản"
            description="Mã QR dẫn tới tất cả phiên bản và giấy phép tương ứng."
          />
          {wallet && wallet === group.owner && (
            <InfoSection className="mt-6" title="Quản lý phiên bản" icon={<RectangleStackIcon />}>
              {group.versions.length >= MAX_GROUP_VERSIONS ? (
                <p className="bqs-help">Hồ sơ đã có tối đa {MAX_GROUP_VERSIONS} phiên bản.</p>
              ) : editing ? (
                signedIn ? (
                  <AddVersionForm key={wallet} group={group} wallet={wallet} />
                ) : (
                  <WalletSession />
                )
              ) : (
                <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
                  Thêm phiên bản
                </button>
              )}
            </InfoSection>
          )}
        </>
      )}
    </div>
  );
}

function AddVersionForm({ group, wallet }: { group: WorkGroup; wallet: string }) {
  const { works, isLoading, error: catalogError } = useRegisteredWorks();
  const [fileHash, setFileHash] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const queryClient = useQueryClient();
  const candidates = works.filter(
    work => work.registrant.toLowerCase() === wallet && !group.versions.some(row => row.fileHash === work.fileHash),
  );
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await copyrightApi("groups", "PUT", { id: group.id, fileHash }, wallet);
      setFileHash("");
      await queryClient.invalidateQueries({ queryKey: groupKey });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa thêm được phiên bản.");
    } finally {
      setBusy(false);
    }
  }
  if (catalogError)
    return (
      <Notice tone="error" role="alert">
        {catalogError.message}
      </Notice>
    );
  if (isLoading) return <p role="status">Đang tải tệp đã đăng ký…</p>;
  if (!candidates.length) return <p className="bqs-help">Ví này chưa có tệp khác để thêm vào hồ sơ.</p>;
  return (
    <form onSubmit={submit} className="bqs-form space-y-3">
      <label className="block">
        <span className="label">Tệp đã đăng ký</span>
        <select
          className="select select-bordered w-full"
          required
          disabled={busy}
          value={fileHash}
          onChange={event => setFileHash(event.target.value)}
        >
          <option value="">Chọn phiên bản</option>
          {candidates.map(work => (
            <option key={work.fileHash} value={work.fileHash}>
              {work.title} · {WORK_TYPE_LABELS[work.workType]} · {work.fileHash.slice(0, 10)}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      <button type="submit" className="btn btn-primary btn-sm" disabled={!fileHash || busy}>
        {busy ? "Đang thêm…" : "Thêm vào hồ sơ"}
      </button>
    </form>
  );
}
