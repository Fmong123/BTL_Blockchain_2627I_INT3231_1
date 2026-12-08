"use client";

import { useState } from "react";
import type { SubmitEvent } from "react";
import Link from "next/link";
import { Address, AddressInput } from "@scaffold-ui/components";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSignMessage } from "wagmi";
import { UsersIcon } from "@heroicons/react/24/outline";
import { InfoSection } from "~~/components/copyright/InfoSection";
import { Notice } from "~~/components/copyright/Notice";
import { WalletSession, copyrightApi, useWalletSession } from "~~/components/copyright/WalletSession";
import { copyrightChain } from "~~/copyright.config";
import { addressSchema } from "~~/utils/copyrightDetails";
import { getParsedError } from "~~/utils/scaffold-eth";
import { verificationPath } from "~~/utils/shareLinks";
import type { PublicWorkCredit, WorkCreditInvitation } from "~~/utils/workCollaboration";

const creditKey = ["copyright", "work-credits"];
type Credits = { credits: PublicWorkCredit[]; hasPending: boolean };

export function WorkCreditsPanel({ fileHash, registrant }: { fileHash: string; registrant: string }) {
  const { wallet, signedIn } = useWalletSession();
  const owner = wallet === registrant.toLowerCase();
  const [inviting, setInviting] = useState(false);
  const [canceling, setCanceling] = useState<string>();
  const [cancelError, setCancelError] = useState("");
  const queryClient = useQueryClient();
  const path = "credits?hash=" + fileHash;
  const managing = Boolean(owner && signedIn && wallet);
  const query = useQuery({
    queryKey: [...creditKey, fileHash, managing ? wallet : null],
    queryFn: () =>
      copyrightApi<Credits>(managing ? path + "&manage=1" : path, "GET", undefined, managing ? wallet : undefined),
    retry: false,
    refetchOnWindowFocus: true,
    refetchInterval: state => (state.state.data?.hasPending ? 10_000 : false),
  });
  const mine = useQuery({
    queryKey: [...creditKey, "mine", fileHash, wallet],
    queryFn: () => copyrightApi<{ invitations: WorkCreditInvitation[] }>(path + "&mine=1", "GET", undefined, wallet),
    enabled: signedIn && !owner,
    retry: false,
  });
  const credits = query.data?.credits ?? [];
  const hasPending = query.data?.hasPending;
  if (!owner && !hasPending && !credits.length && !mine.data?.invitations.length) return null;

  async function cancel(id: string) {
    setCancelError("");
    setCanceling(id);
    try {
      await copyrightApi("credits", "DELETE", { id }, wallet);
      await queryClient.invalidateQueries({ queryKey: creditKey });
    } catch (err) {
      setCancelError(err instanceof Error ? err.message : "Chưa thu hồi được lời mời.");
    } finally {
      setCanceling(undefined);
    }
  }

  return (
    <InfoSection
      className="mt-6"
      title="Xác nhận vai trò"
      description="Chữ ký áp dụng cho phiên bản này."
      icon={<UsersIcon />}
    >
      <div className="space-y-3">
        {query.error && (
          <Notice tone="error" role="alert">
            {query.error.message}
          </Notice>
        )}
        {credits.length > 0 && (
          <ul className="space-y-2">
            {credits.map(credit => (
              <li key={credit.id} className="bqs-inset-panel flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <strong className="block break-words">{credit.name}</strong>
                  <span className="block break-words">{credit.role}</span>
                  {credit.signer && (
                    <Address address={credit.signer} chain={copyrightChain} size="sm" onlyEnsOrAddress />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`badge ${credit.confirmedAt ? "badge-success" : "badge-outline"}`}>
                    {credit.confirmedAt ? "Đã ký" : "Chờ xác nhận"}
                  </span>
                  {managing && !credit.confirmedAt && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      disabled={Boolean(canceling)}
                      onClick={() => cancel(credit.id)}
                    >
                      {canceling === credit.id ? "Đang thu hồi…" : "Thu hồi lời mời"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
        {cancelError && (
          <Notice tone="error" role="alert">
            {cancelError}
          </Notice>
        )}
        {owner &&
          (inviting ? (
            signedIn && wallet ? (
              <InviteCreditForm key={wallet} wallet={wallet} fileHash={fileHash} />
            ) : (
              <WalletSession />
            )
          ) : (
            <button type="button" className="btn btn-outline btn-sm" onClick={() => setInviting(true)}>
              Mời đồng tác giả
            </button>
          ))}
        {!owner && hasPending && (
          <p className="bqs-help">Có lời mời đang chờ ký. Tên và vai trò sẽ hiển thị sau khi được xác nhận.</p>
        )}
        {!owner && wallet && !signedIn && hasPending && <WalletSession />}
        {mine.error && (
          <Notice tone="error" role="alert">
            {mine.error.message}
          </Notice>
        )}
        {!owner && wallet && signedIn && (
          <SignCreditList
            key={wallet}
            invitations={(mine.data?.invitations ?? []).filter(item => !item.confirmedAt)}
            wallet={wallet}
          />
        )}
      </div>
    </InfoSection>
  );
}

function InviteCreditForm({ wallet, fileHash }: { wallet: string; fileHash: string }) {
  const [recipient, setRecipient] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const queryClient = useQueryClient();
  async function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSent(false);
    if (!addressSchema.safeParse(recipient).success) {
      setError("Nhập địa chỉ ví hợp lệ của người được mời.");
      return;
    }
    setBusy(true);
    try {
      await copyrightApi("credits", "PUT", { fileHash, recipient, name, role }, wallet);
      setRecipient("");
      setName("");
      setRole("");
      setSent(true);
      await queryClient.invalidateQueries({ queryKey: creditKey });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa gửi được lời mời.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="bqs-form space-y-3">
      <fieldset disabled={busy} className="space-y-3">
        <label className="block">
          <span className="label">Ví được mời</span>
          <div className="bqs-address-input">
            <AddressInput name="credit-recipient" value={recipient} onChange={setRecipient} placeholder="0x…" />
          </div>
        </label>
        <div className="bqs-field-grid">
          <label>
            <span className="label">Tên hiển thị</span>
            <input
              className="input input-bordered w-full"
              required
              maxLength={120}
              value={name}
              onChange={event => setName(event.target.value)}
            />
          </label>
          <label>
            <span className="label">Vai trò của người được mời</span>
            <input
              className="input input-bordered w-full"
              required
              maxLength={80}
              placeholder="Ví dụ dựng MV"
              value={role}
              onChange={event => setRole(event.target.value)}
            />
          </label>
        </div>
        <p className="bqs-help">
          Dùng tên hiển thị mà người được mời đồng ý công khai. Họ có thể mở lời mời trong Quản lý của tôi.
        </p>
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={busy || !recipient || !name.trim() || !role.trim()}
        >
          {busy ? "Đang lưu…" : "Gửi lời mời"}
        </button>
      </fieldset>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      {sent && (
        <Notice tone="success" role="status">
          Đã lưu lời mời cho ví được chọn.
        </Notice>
      )}
    </form>
  );
}

export function CreditInbox() {
  const { wallet, signedIn } = useWalletSession();
  const query = useInfiniteQuery({
    queryKey: [...creditKey, "inbox", wallet],
    queryFn: ({ pageParam }) =>
      copyrightApi<{ invitations: WorkCreditInvitation[]; nextCursor: string | null }>(
        "credits?inbox=1" + (pageParam ? "&before=" + encodeURIComponent(pageParam) : ""),
        "GET",
        undefined,
        wallet,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: page => page.nextCursor,
    enabled: signedIn,
    retry: false,
    refetchOnWindowFocus: true,
  });
  if (!signedIn || !wallet)
    return (
      <div className="mt-6">
        <WalletSession />
      </div>
    );
  const invitations = query.data?.pages.flatMap(page => page.invitations) ?? [];
  return (
    <InfoSection className="mt-6" title="Lời mời xác nhận vai trò" icon={<UsersIcon />}>
      {query.isPending && <p role="status">Đang tải lời mời…</p>}
      {query.error && (
        <Notice tone="error" role="alert">
          {query.error.message}
        </Notice>
      )}
      {query.data && invitations.length === 0 && !query.hasNextPage && (
        <p className="bqs-help">Ví này chưa có lời mời đang chờ.</p>
      )}
      <SignCreditList key={wallet} invitations={invitations} wallet={wallet} />
      {query.hasNextPage && (
        <button
          type="button"
          className="btn btn-outline btn-sm mt-3"
          disabled={query.isFetching}
          onClick={() => query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Đang tải…" : "Xem thêm lời mời"}
        </button>
      )}
    </InfoSection>
  );
}

function SignCreditList({ invitations, wallet }: { invitations: WorkCreditInvitation[]; wallet: string }) {
  const [busy, setBusy] = useState<string>();
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const { signMessageAsync } = useSignMessage();
  const queryClient = useQueryClient();
  async function confirm(invitation: WorkCreditInvitation) {
    setBusy(invitation.id);
    setError("");
    setDone(false);
    try {
      const signature = await signMessageAsync({ message: invitation.message, account: addressSchema.parse(wallet) });
      await copyrightApi("credits", "POST", { id: invitation.id, signature }, wallet);
      await queryClient.invalidateQueries({ queryKey: creditKey });
      setDone(true);
    } catch (err) {
      setError(getParsedError(err));
    } finally {
      setBusy(undefined);
    }
  }
  if (!invitations.length && !error && !done) return null;
  return (
    <div className="space-y-3">
      {invitations.map(invitation => (
        <div key={invitation.id} className="bqs-inset-panel space-y-2">
          <Link className="link font-semibold break-words" href={verificationPath(invitation.fileHash)}>
            {invitation.title ?? "Xem phiên bản được mời"}
          </Link>
          <p className="m-0 break-words">
            {invitation.name} · {invitation.role}
          </p>
          <p className="bqs-help">Khi xác nhận, tên, vai trò và địa chỉ ví ký sẽ hiển thị trong hồ sơ phiên bản.</p>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={Boolean(busy)}
            onClick={() => confirm(invitation)}
          >
            {busy === invitation.id ? "Đang xác nhận…" : "Ký xác nhận vai trò"}
          </button>
        </div>
      ))}
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
      {done && (
        <Notice tone="success" role="status">
          Đã ký xác nhận vai trò.
        </Notice>
      )}
    </div>
  );
}
