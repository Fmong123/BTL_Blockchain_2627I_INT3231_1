"use client";

import { useState } from "react";
import type { SubmitEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSignMessage } from "wagmi";
import { ArrowDownIcon, ArrowRightIcon, ShareIcon } from "@heroicons/react/24/outline";
import { InfoSection } from "~~/components/copyright/InfoSection";
import { Notice } from "~~/components/copyright/Notice";
import { WalletSession, copyrightApi, useWalletSession } from "~~/components/copyright/WalletSession";
import { addressSchema } from "~~/utils/copyrightDetails";
import { getParsedError } from "~~/utils/scaffold-eth";
import { verificationPath } from "~~/utils/shareLinks";
import { parseFileHash } from "~~/utils/workFiles";
import { originKinds, originProposal } from "~~/utils/workOrigins";
import type { OriginProposal, WorkOrigin } from "~~/utils/workOrigins";

const key = ["copyright", "work-origins"];
type OriginsPage = { origins: WorkOrigin[]; hasMore: boolean };

function OriginLink({ hash, title }: { hash: string; title: string }) {
  return (
    <Link href={verificationPath(hash)} className="link font-semibold break-words">
      {title}
    </Link>
  );
}

function OriginDiagram({ origins }: { origins: WorkOrigin[] }) {
  const branches = new Map<WorkOrigin["sourceHash"], WorkOrigin[]>();
  for (const origin of origins) {
    const branch = branches.get(origin.sourceHash) ?? [];
    branch.push(origin);
    branches.set(origin.sourceHash, branch);
  }
  const targets = new Set(origins.map(origin => origin.targetHash));
  const ordered: WorkOrigin[][] = [];
  const visited = new Set<string>();
  function addBranch(sourceHash: WorkOrigin["sourceHash"]) {
    const branch = branches.get(sourceHash);
    if (!branch || visited.has(sourceHash)) return;
    visited.add(sourceHash);
    ordered.push(branch);
    for (const edge of branch) addBranch(edge.targetHash);
  }
  for (const sourceHash of branches.keys()) if (!targets.has(sourceHash)) addBranch(sourceHash);
  return (
    <ul className="m-0 space-y-3 p-0" aria-label="Các nhánh nguồn gốc đã xác nhận">
      {ordered.map(branch => {
        const source = branch[0];
        return (
          <li
            className="bqs-inset-panel grid min-w-0 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] sm:items-center"
            key={source.sourceHash}
          >
            <div className="min-w-0">
              <p className="bqs-help m-0">Bản nguồn</p>
              <OriginLink hash={source.sourceHash} title={source.sourceTitle} />
            </div>
            <ul className="m-0 min-w-0 space-y-2 p-0">
              {branch.map(edge => (
                <li
                  className="flex min-w-0 items-center gap-2 rounded-lg border border-base-300 px-3 py-2"
                  key={edge.id}
                >
                  <ArrowRightIcon className="hidden size-4 shrink-0 sm:block" aria-hidden="true" />
                  <ArrowDownIcon className="size-4 shrink-0 sm:hidden" aria-hidden="true" />
                  <div className="min-w-0">
                    <span className="block text-sm">{originKinds[edge.kind]}</span>
                    <OriginLink hash={edge.targetHash} title={edge.targetTitle} />
                    <span className="block text-xs text-base-content/70">
                      {edge.sourceWallet === edge.targetWallet ? "Một ví đã ký" : "Hai ví đã ký"}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

function Pagination({ page, more, change }: { page: number; more?: boolean; change: (page: number) => void }) {
  if (!page && !more) return null;
  return (
    <nav className="mt-3 flex flex-wrap items-center gap-2" aria-label="Phân trang nguồn gốc">
      <button type="button" className="btn btn-outline btn-sm" disabled={!page} onClick={() => change(page - 1)}>
        Trang trước
      </button>
      <span aria-live="polite">Trang {page + 1}</span>
      <button type="button" className="btn btn-outline btn-sm" disabled={!more} onClick={() => change(page + 1)}>
        Trang sau
      </button>
    </nav>
  );
}

export function WorkOriginPanel({ hash, group, registrant }: { hash?: string; group?: string; registrant?: string }) {
  const { wallet, signedIn } = useWalletSession();
  const owner = Boolean(wallet && wallet === registrant?.toLowerCase());
  const [editing, setEditing] = useState(false);
  const [page, setPage] = useState(0);
  const scope = group ? "group=" + group : "hash=" + hash;
  const query = useQuery({
    queryKey: [...key, scope, page],
    queryFn: () => copyrightApi<OriginsPage>("origins?" + scope + "&page=" + page),
    retry: false,
    refetchOnWindowFocus: true,
  });
  const origins = query.data?.origins ?? [];
  if (!owner && !group && !page && !origins.length && !query.data?.hasMore) return null;
  return (
    <InfoSection title="Sơ đồ nguồn gốc" className="mt-6" icon={<ShareIcon />}>
      <div className="space-y-3">
        {query.error && (
          <Notice tone="error" role="alert">
            {query.error.message}
          </Notice>
        )}
        {query.isPending ? (
          <p role="status">Đang tải sơ đồ…</p>
        ) : origins.length ? (
          <OriginDiagram origins={origins} />
        ) : (
          !query.error && <p className="bqs-help">Chưa có quan hệ nguồn gốc đã xác nhận trên trang này.</p>
        )}
        <Pagination page={page} more={query.data?.hasMore} change={setPage} />
        {owner &&
          hash &&
          (editing ? (
            signedIn && wallet ? (
              <SuggestOrigin key={wallet} wallet={wallet} hash={hash} />
            ) : (
              <WalletSession />
            )
          ) : (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setEditing(true)}>
              Khai bản nguồn
            </button>
          ))}
        {owner && hash && signedIn && wallet && <PendingOrigins key={wallet} wallet={wallet} hash={hash} />}
      </div>
    </InfoSection>
  );
}

function SuggestOrigin({ wallet, hash }: { wallet: string; hash: string }) {
  const [source, setSource] = useState("");
  const [kind, setKind] = useState<OriginProposal["kind"]>("remix");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  async function suggest(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const value = source.trim();
      const sourceHash = value.includes("/works/verify?")
        ? new URL(value, window.location.origin).searchParams.get("hash")
        : value;
      const fields = originProposal.parse({ sourceHash: parseFileHash(sourceHash ?? ""), targetHash: hash, kind });
      const { message } = await copyrightApi<{ message: string }>("origins", "PUT", fields, wallet);
      const signature = await signMessageAsync({ message, account: addressSchema.parse(wallet) });
      const { confirmed } = await copyrightApi<{ confirmed: boolean }>(
        "origins",
        "POST",
        { ...fields, signature },
        wallet,
      );
      setStatus(
        confirmed ? "Đã thêm vào sơ đồ." : "Đã gửi đề xuất. Ví bản nguồn có thể ký trong Quản lý của tôi → Nguồn gốc.",
      );
      setSource("");
      await queryClient.invalidateQueries({ queryKey: key });
    } catch (err) {
      setError(getParsedError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={suggest} className="bqs-form bqs-inset-panel space-y-3">
      <fieldset disabled={busy} className="space-y-3">
        <label className="block">
          <span className="label">SHA-256 hoặc link xác minh của bản nguồn</span>
          <input
            required
            className="input input-bordered w-full"
            value={source}
            onChange={event => setSource(event.target.value)}
            spellCheck={false}
            aria-describedby="origin-source-help"
          />
        </label>
        <p id="origin-source-help" className="bqs-help">
          Dùng bản nguồn đã được đăng ký trước phiên bản này. Theo Điều 14 và Điều 20 Luật SHTT, việc làm tác phẩm phái
          sinh cần có sự cho phép hợp pháp của chủ sở hữu bản gốc; xác nhận nguồn gốc không thay thế giấy phép.
        </p>
        <label className="block">
          <span className="label">Quan hệ giữa hai phiên bản</span>
          <select
            className="select select-bordered w-full"
            value={kind}
            onChange={event => setKind(event.target.value as OriginProposal["kind"])}
          >
            {Object.entries(originKinds).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="btn btn-primary btn-sm" disabled={!source.trim() || busy}>
          {busy ? "Đang lưu…" : "Ký đề xuất nguồn gốc"}
        </button>
      </fieldset>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      {status && (
        <Notice tone="success" role="status">
          {status}
        </Notice>
      )}
    </form>
  );
}

export function OriginInbox() {
  const { wallet, signedIn } = useWalletSession();
  return (
    <InfoSection title="Đề xuất nguồn gốc" className="mt-6" icon={<ShareIcon />}>
      {wallet && signedIn ? <PendingOrigins wallet={wallet} key={wallet} /> : <WalletSession />}
    </InfoSection>
  );
}

function PendingOrigins({ wallet, hash }: { wallet: string; hash?: string }) {
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: [...key, "pending", wallet, hash, page],
    queryFn: () =>
      copyrightApi<OriginsPage>(
        "origins?mine=1&page=" + page + (hash ? "&hash=" + hash : ""),
        "GET",
        undefined,
        wallet,
      ),
    retry: false,
    refetchOnWindowFocus: true,
  });
  async function approve(item: WorkOrigin) {
    if (!item.approvalMessage || busy) return;
    setBusy(item.id);
    setError("");
    setDone("");
    try {
      const signature = await signMessageAsync({ message: item.approvalMessage, account: addressSchema.parse(wallet) });
      await copyrightApi("origins", "POST", { id: item.id, signature }, wallet);
      await queryClient.invalidateQueries({ queryKey: key });
      setDone("Đã xác nhận và công khai nguồn gốc.");
    } catch (err) {
      setError(getParsedError(err));
    } finally {
      setBusy(undefined);
    }
  }
  async function cancel(item: WorkOrigin) {
    if (busy) return;
    setBusy(item.id);
    setError("");
    setDone("");
    try {
      await copyrightApi("origins", "DELETE", { id: item.id }, wallet);
      await queryClient.invalidateQueries({ queryKey: key });
      setDone(item.approvalMessage ? "Đã từ chối đề xuất nguồn gốc." : "Đã thu hồi đề xuất nguồn gốc.");
    } catch (err) {
      setError(getParsedError(err));
    } finally {
      setBusy(undefined);
    }
  }
  const origins = query.data?.origins ?? [];
  return (
    <>
      {query.error && (
        <Notice tone="error" role="alert">
          {query.error.message}
        </Notice>
      )}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      {done && (
        <Notice role="status" tone="success">
          {done}
        </Notice>
      )}
      {!hash && query.isPending && <p role="status">Đang tải đề xuất…</p>}
      {!hash && query.isSuccess && !origins.length && <p className="bqs-help">Trang này chưa có đề xuất đang chờ.</p>}
      {!!origins.length && (
        <ul className="m-0 space-y-3 p-0" aria-label="Đề xuất đang chờ">
          {origins.map(item => (
            <li className="bqs-inset-panel space-y-2" key={item.id}>
              <p className="m-0">
                <OriginLink hash={item.sourceHash} title={item.sourceTitle} /> <span aria-hidden="true">→</span>
                <span className="sr-only"> phát triển thành </span>{" "}
                <OriginLink hash={item.targetHash} title={item.targetTitle} />
              </p>
              <p className="bqs-help m-0">
                {originKinds[item.kind]} · {item.approvalMessage ? "Chờ chữ ký của bạn" : "Chờ chữ ký của ví bản nguồn"}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {item.approvalMessage && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={Boolean(busy)}
                    onClick={() => approve(item)}
                  >
                    {busy === item.id ? "Đang xử lý…" : "Ký xác nhận nguồn gốc"}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  disabled={Boolean(busy)}
                  onClick={() => cancel(item)}
                >
                  {busy === item.id ? "Đang xử lý…" : item.approvalMessage ? "Từ chối đề xuất" : "Thu hồi đề xuất"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} more={query.data?.hasMore} change={setPage} />
    </>
  );
}
