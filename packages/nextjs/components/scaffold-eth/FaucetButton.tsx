"use client";

import { useState } from "react";
import { useWatchBalance } from "@scaffold-ui/hooks";
import { createWalletClient, http, parseEther } from "viem";
import { useAccount } from "wagmi";
import { BanknotesIcon } from "@heroicons/react/24/outline";
import { localCopyrightChain } from "~~/copyright.config";
import { useTransactor } from "~~/hooks/scaffold-eth";

// Number of ETH faucet sends to an address
const NUM_OF_ETH = "1";
const FAUCET_ADDRESS = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

const localWalletClient = createWalletClient({
  chain: localCopyrightChain,
  transport: http(),
});

/**
 * FaucetButton button which lets you grab eth.
 */
export const FaucetButton = ({ showLabel = false }: { showLabel?: boolean }) => {
  const { address, chain: ConnectedChain } = useAccount();

  const { data: balance, refetch } = useWatchBalance({ address, chain: localCopyrightChain });

  const [loading, setLoading] = useState(false);

  const faucetTxn = useTransactor(localWalletClient);

  const sendETH = async () => {
    if (!address) return;
    try {
      setLoading(true);
      await faucetTxn({
        account: FAUCET_ADDRESS,
        to: address,
        value: parseEther(NUM_OF_ETH),
      });
      await refetch();
    } catch (error) {
      console.error("⚡️ ~ file: FaucetButton.tsx:sendETH ~ error", error);
    } finally {
      setLoading(false);
    }
  };

  // Render only on local chain
  if (ConnectedChain?.id !== localCopyrightChain.id) {
    return null;
  }

  const isBalanceZero = balance && balance.value === 0n;

  return (
    <div
      className={
        showLabel
          ? ""
          : !isBalanceZero
            ? "ml-1"
            : "ml-1 tooltip tooltip-bottom tooltip-primary tooltip-open font-bold before:left-auto before:right-0 before:transform-none before:translate-none before:content-[attr(data-tip)]"
      }
      data-tip="Nhận ETH thử nghiệm"
    >
      <button
        type="button"
        className="btn btn-secondary btn-sm px-2"
        onClick={sendETH}
        disabled={loading}
        aria-label="Nhận 1 ETH thử nghiệm"
        title="Nhận 1 ETH thử nghiệm"
      >
        {!loading ? (
          <BanknotesIcon className="h-4 w-4" />
        ) : (
          <span className="loading loading-spinner loading-xs"></span>
        )}
        {showLabel && "Nhận 1 ETH thử nghiệm"}
      </button>
    </div>
  );
};
