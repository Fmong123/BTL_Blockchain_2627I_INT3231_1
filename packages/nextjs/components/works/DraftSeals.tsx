"use client";

import { useState } from "react";
import type { SubmitEvent } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toHex } from "viem";
import { useAccount, usePublicClient, useSendTransaction } from "wagmi";
import { LockClosedIcon, LockOpenIcon } from "@heroicons/react/24/outline";
import { PageHeader } from "~~/components/PageHeader";
import { InfoSection } from "~~/components/copyright/InfoSection";
import { Notice } from "~~/components/copyright/Notice";
import { WalletSession, copyrightApi, useWalletSession } from "~~/components/copyright/WalletSession";
import { WorkFilePicker } from "~~/components/works/WorkFilePicker";
import { copyrightChain, transactionUrl } from "~~/copyright.config";
import { draftOpeningSchema, draftProofSchema, readDraftSeal, sealInput } from "~~/utils/draftSeal";
import type { DraftProof, SealBlock } from "~~/utils/draftSeal";
import { hashFile } from "~~/utils/hashFile";
import { getParsedError } from "~~/utils/scaffold-eth";
import { verificationPath } from "~~/utils/shareLinks";
import type { SelectedWorkFile } from "~~/utils/workFiles";

const sealKey = ["copyright", "draft-seal"];
type PublishedSeal = { proof: DraftProof; block: SealBlock };

async function loadProof(file: File) {
  if (file.size > 4096) throw new Error("Chọn tệp mã mở JSON tối đa 4 KB.");
  const proof = await file
    .text()
    .then(text => draftProofSchema.safeParse(JSON.parse(text)))
    .catch(() => null);
  if (!proof?.success) throw new Error("Tệp mã mở không đúng định dạng.");
  return proof.data;
}

function downloadProof(proof: DraftProof) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(proof, null, 2)], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "bqs-ma-mo-" + proof.transactionHash.slice(2, 14) + ".json";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function SealInfo({ proof, block }: PublishedSeal) {
  const date = new Date(Number(block.timestamp) * 1000).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
  return (
    <dl className="bqs-work-data">
      <dt>Thời điểm ghi dấu</dt>
      <dd>{date} (giờ Việt Nam)</dd>
      <dt>Block</dt>
      <dd>#{block.number}</dd>
      <dt>Ví niêm phong</dt>
      <dd className="break-all font-mono">{proof.wallet}</dd>
      <dt>Giao dịch</dt>
      <dd>
        <Link className="link break-all" href={transactionUrl(proof.transactionHash)}>
          {proof.transactionHash}
        </Link>
      </dd>
    </dl>
  );
}

export function DraftSealScreen() {
  const { address, chainId } = useAccount();
  const client = usePublicClient({ chainId: copyrightChain.id });
  const { sendTransactionAsync } = useSendTransaction();
  const [selection, setSelection] = useState<SelectedWorkFile>();
  const [hashing, setHashing] = useState(false);
  const [sending, setSending] = useState(false);
  const [proof, setProof] = useState<DraftProof>();
  const [block, setBlock] = useState<SealBlock>();
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  async function createSeal(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!address || chainId !== copyrightChain.id || !client || !selection || sending) return;
    setError("");
    setSending(true);
    setBlock(undefined);
    setProof(undefined);
    setSaved(false);
    try {
      const opening = draftOpeningSchema.parse({
        version: 1,
        chainId,
        wallet: address,
        fileHash: selection.fileHash,
        salt: toHex(crypto.getRandomValues(new Uint8Array(32))),
      });
      const hash = await sendTransactionAsync({
        account: address,
        chainId,
        to: address,
        value: 0n,
        data: sealInput(opening),
      });
      setProof({ ...opening, transactionHash: hash });
      const receipt = await client.waitForTransactionReceipt({ hash, timeout: 25_000 });
      const confirmed = { ...opening, transactionHash: receipt.transactionHash };
      setProof(confirmed);
      setBlock(await readDraftSeal(confirmed, client, chainId));
    } catch (err) {
      setError(getParsedError(err));
    } finally {
      setSending(false);
    }
  }
  return (
    <div className="bqs-page">
      <PageHeader
        title="Niêm phong bản nháp"
        description="Ghi dấu thời điểm của một tệp trước khi công bố."
        backHref="/works"
        backLabel="Tác phẩm"
      />
      <InfoSection title="Tạo niêm phong" icon={<LockClosedIcon />}>
        <form onSubmit={createSeal} className="bqs-form space-y-4">
          <WorkFilePicker
            value={selection}
            onChange={setSelection}
            onBusyChange={setHashing}
            disabled={sending || Boolean(proof && !saved)}
          />
          <p className="bqs-help">
            Giao dịch 0 ETH gửi về chính ví của bạn và có phí mạng. Trên blockchain chỉ có dấu niêm phong. Hãy tải và
            giữ riêng tệp mã mở cùng bản nháp.
          </p>
          {!address ? (
            <p className="bqs-help">Kết nối ví ở đầu trang để gửi giao dịch niêm phong.</p>
          ) : chainId !== copyrightChain.id ? (
            <Notice tone="error">Chuyển ví sang mạng {copyrightChain.name} để niêm phong.</Notice>
          ) : null}
          <button
            type="submit"
            className="btn btn-primary"
            disabled={
              !selection ||
              !address ||
              !client ||
              chainId !== copyrightChain.id ||
              hashing ||
              sending ||
              Boolean(proof && !saved)
            }
          >
            {sending ? "Đang ghi dấu…" : "Ghi dấu niêm phong"}
          </button>
        </form>
        {proof && (
          <div className="bqs-inset-panel mt-4 space-y-3">
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                downloadProof(proof);
                setSaved(true);
              }}
            >
              Tải tệp mã mở
            </button>
            {block ? (
              <SealInfo proof={proof} block={block} />
            ) : (
              <p role="status">Có thể lưu mã mở ngay và đối chiếu lại sau khi giao dịch xác nhận.</p>
            )}
          </div>
        )}
        {error && (
          <Notice tone="error" role="alert" className="mt-4">
            {error}
          </Notice>
        )}
      </InfoSection>
      <OpenSeal />
    </div>
  );
}

function OpenSeal() {
  const client = usePublicClient({ chainId: copyrightChain.id });
  const [file, setFile] = useState<File>();
  const [original, setOriginal] = useState<File>();
  const [result, setResult] = useState<PublishedSeal & { fileMatches?: boolean }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function open(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || !client || busy) return;
    setBusy(true);
    setResult(undefined);
    setError("");
    try {
      const proof = await loadProof(file);
      const block = await readDraftSeal(proof, client, copyrightChain.id);
      const fileMatches = original ? (await hashFile(original)) === proof.fileHash : undefined;
      setResult({ proof, block, fileMatches });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa đối chiếu được niêm phong.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <InfoSection className="mt-6" title="Đối chiếu niêm phong" icon={<LockOpenIcon />}>
      <form className="bqs-form" onSubmit={open}>
        <fieldset disabled={busy} className="space-y-3">
          <label className="block">
            <span className="label">Tệp mã mở JSON</span>
            <input
              type="file"
              accept=".json"
              className="file-input w-full"
              required
              onChange={event => {
                setFile(event.target.files?.[0]);
                setResult(undefined);
              }}
            />
          </label>
          <label className="block">
            <span className="label">Tệp bản nháp để đối chiếu (nếu có)</span>
            <input
              type="file"
              className="file-input w-full"
              onChange={event => {
                setOriginal(event.target.files?.[0]);
                setResult(undefined);
              }}
            />
          </label>
          <button type="submit" className="btn btn-outline" disabled={busy || !file || !client}>
            {busy ? "Đang đối chiếu…" : "Kiểm tra mã mở"}
          </button>
        </fieldset>
      </form>
      {error && (
        <Notice tone="error" role="alert" className="mt-4">
          {error}
        </Notice>
      )}
      {result && (
        <div className="mt-4 space-y-3">
          <Notice role="status" tone={result.fileMatches === false ? "error" : "success"}>
            {result.fileMatches === undefined
              ? "Mã mở khớp với giao dịch niêm phong."
              : result.fileMatches
                ? "Tệp và mã mở khớp với giao dịch niêm phong."
                : "Mã mở hợp lệ, nhưng tệp đã chọn có SHA-256 khác."}
          </Notice>
          <SealInfo {...result} />
          <Link href={verificationPath(result.proof.fileHash)} className="link">
            Tra cứu đăng ký của tệp này
          </Link>
        </div>
      )}
    </InfoSection>
  );
}

export function WorkDraftSeal({ fileHash, registrant }: { fileHash: string; registrant: string }) {
  const { wallet, signedIn } = useWalletSession();
  const [editing, setEditing] = useState(false);
  const query = useQuery({
    queryKey: [...sealKey, fileHash],
    queryFn: () => copyrightApi<{ seal: PublishedSeal | null }>("seals?hash=" + fileHash),
    retry: false,
  });
  const seal = query.data?.seal;
  const owner = wallet === registrant.toLowerCase();
  if (!seal && !owner) return null;
  return (
    <InfoSection title="Dấu niêm phong bản nháp" className="mt-6" icon={<LockClosedIcon />}>
      {seal ? (
        <>
          <p className="bqs-help">Dấu này được ghi trước giao dịch đăng ký và khớp với SHA-256 của phiên bản.</p>
          <SealInfo {...seal} />
          <button className="btn btn-outline btn-sm mt-3" onClick={() => downloadProof(seal.proof)} type="button">
            Tải mã mở đã công khai
          </button>
        </>
      ) : query.error ? (
        <Notice tone="error" role="alert">
          {query.error.message}
        </Notice>
      ) : editing ? (
        signedIn && wallet ? (
          <PublishSeal key={wallet} wallet={wallet} fileHash={fileHash} />
        ) : (
          <WalletSession />
        )
      ) : (
        <button
          type="button"
          className="btn btn-outline btn-sm"
          disabled={query.isPending}
          onClick={() => setEditing(true)}
        >
          Gắn mã mở niêm phong
        </button>
      )}
    </InfoSection>
  );
}

function PublishSeal({ wallet, fileHash }: { wallet: string; fileHash: string }) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const queryClient = useQueryClient();
  async function publish(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file || busy) return;
    setBusy(true);
    setError("");
    try {
      const proof = await loadProof(file);
      if (proof.fileHash !== fileHash) throw new Error("Mã mở thuộc về tệp khác.");
      await copyrightApi("seals", "PUT", proof, wallet);
      await queryClient.invalidateQueries({ queryKey: [...sealKey, fileHash] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa công khai được mã mở.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={publish} className="bqs-form space-y-3">
      <label className="block">
        <span className="label">Tệp mã mở JSON</span>
        <input
          required
          type="file"
          accept=".json"
          className="file-input w-full"
          disabled={busy}
          onChange={event => setFile(event.target.files?.[0])}
        />
      </label>
      <p className="bqs-help">Sau khi gắn, mọi người có thể tải mã mở và tự đối chiếu với blockchain.</p>
      <button type="submit" className="btn btn-primary btn-sm" disabled={!file || busy}>
        {busy ? "Đang công khai…" : "Công khai mã mở"}
      </button>
      {error && (
        <Notice tone="error" role="alert">
          {error}
        </Notice>
      )}
    </form>
  );
}
