import { useState } from "react";
import { AmountInput, Button, Segmented, Skeleton, Stat } from "../components/ui";
import { lendDepositIx, lendWithdrawIx, toMicro } from "../lib/client";
import { useData } from "../lib/data";
import { bps, pctNum, usdc } from "../lib/format";
import { useAction } from "../lib/useAction";
import { useWallet } from "../lib/wallet";

const VIRTUAL_SHARES = 1_000_000n;
const VIRTUAL_ASSETS = 1n;

export function LendPage() {
  const { pool, user, loading } = useData();
  const { wallet } = useWallet();
  const { run, pending } = useAction();
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [amount, setAmount] = useState("");

  const raw = toMicro(amount);
  const balance = mode === "deposit" ? user?.usdc ?? 0n : user?.lenderAssets ?? 0n;
  // Withdrawals are limited by pool cash (borrowed USDC is not in the vault).
  const withdrawable = pool && user ? (user.lenderAssets < pool.cash ? user.lenderAssets : pool.cash) : 0n;
  const max = mode === "deposit" ? balance : withdrawable;
  const err = wallet && raw > max ? (mode === "deposit" ? "Not enough mUSDC in wallet." : `Max withdrawable now is ${usdc(max)} mUSDC.`) : null;

  /** Shares to burn for `assets` (ceil), capped at the user's shares. */
  const sharesFor = (assets: bigint) => {
    if (!pool || !user) return 0n;
    const num = assets * (pool.totalLenderShares + VIRTUAL_SHARES);
    const den = pool.lenderAssets + VIRTUAL_ASSETS;
    const s = (num + den - 1n) / den;
    return s > user.lenderShares ? user.lenderShares : s;
  };

  return (
    <>
      <div className="page-head">
        <h1>Lend USDC</h1>
        <p>
          Supply mUSDC to the pool and earn interest paid by borrowers. Every loan is backed by outcome tokens valued
          conservatively and liquidated below health 1.0; a 10% reserve factor builds a buffer against bad debt.
        </p>
      </div>
      <div className="grid grid-2">
        <section className="card stack" aria-labelledby="pool-stats">
          <h3 id="pool-stats">Pool</h3>
          {pool ? (
            <div className="grid grid-3">
              <Stat label="Total supplied" value={`$${usdc(pool.lenderAssets)}`} />
              <Stat label="Available cash" value={`$${usdc(pool.cash)}`} />
              <Stat label="Borrowed" value={`$${usdc(pool.debt)}`} />
              <Stat label="Utilization" value={bps(pool.utilizationBps, 1)} />
              <Stat label="Supply APR" value={pctNum(pool.supplyApr, 2)} tone="yes" />
              <Stat label="Borrow APR" value={pctNum(pool.borrowApr, 2)} />
            </div>
          ) : loading ? (
            <Skeleton h={120} />
          ) : (
            <p className="muted">Pool not found.</p>
          )}
          <p className="xs muted">
            Rate model: 2% base, rising 18 points up to 80% utilization, then 150 points more to 100%. Protocol reserves: $
            {pool ? usdc(pool.reserves) : "—"}.
          </p>
        </section>

        <section className="card stack" aria-labelledby="lend-form">
          <h3 id="lend-form">Your supply</h3>
          {wallet && user && (
            <dl className="kv">
              <dt>Supplied (with interest)</dt>
              <dd>${usdc(user.lenderAssets)}</dd>
              <dt>Wallet mUSDC</dt>
              <dd>{usdc(user.usdc)}</dd>
            </dl>
          )}
          <Segmented
            label="Deposit or withdraw"
            value={mode}
            onChange={(v) => (setMode(v), setAmount(""))}
            options={[
              { value: "deposit", label: "Deposit" },
              { value: "withdraw", label: "Withdraw" },
            ]}
          />
          <AmountInput
            label={mode === "deposit" ? "Deposit" : "Withdraw"}
            unit="mUSDC"
            value={amount}
            onChange={setAmount}
            max={wallet ? Number(max) / 1e6 : undefined}
            maxLabel={mode === "deposit" ? "Wallet" : "Withdrawable"}
            error={err}
          />
          <Button
            variant="primary"
            block
            disabled={!wallet || raw === 0n || !!err}
            loading={pending === "lend"}
            onClick={async () => {
              const owner = wallet!.publicKey;
              const ok = await run(
                "lend",
                mode === "deposit" ? `Deposited ${amount} mUSDC.` : `Withdrew ${amount} mUSDC.`,
                async () =>
                  mode === "deposit"
                    ? [await lendDepositIx(owner, raw, pool!.vault)]
                    : await lendWithdrawIx(owner, raw >= user!.lenderAssets ? user!.lenderShares : sharesFor(raw), pool!.vault),
              );
              if (ok) setAmount("");
            }}
          >
            {!wallet ? "Connect a wallet to lend" : mode === "deposit" ? "Deposit mUSDC" : "Withdraw mUSDC"}
          </Button>
          {!wallet && <p className="xs muted">Need test funds? Connect, then use “Get 1,000 test mUSDC” in the wallet menu.</p>}
        </section>
      </div>
    </>
  );
}
