import { useCallback, useEffect, useState } from "react";
import { AmountInput, Button, useToast } from "./ui";
import { useWallet } from "../lib/wallet";
import { useData, type MarketView } from "../lib/data";
import { explainError, toMicro, type MarketRef } from "../lib/client";
import { creditIxs, readCredit, sendCredit, type CreditAction, type CreditState } from "../lib/credit";
import { loanHealth } from "../lib/risk";
import { minOutput, quoteSwap } from "../lib/pm-amm-helpers";
import { usdc } from "../lib/format";
import { config } from "../lib/config";

export function RestrictedCreditPanel({ m, side }: { m: MarketView; side: number }) {
  const { wallet } = useWallet();
  return <CreditPanel key={`${wallet?.publicKey}:${m.listed}:${side}`} m={m} side={side} />;
}
function CreditPanel({ m, side }: { m: MarketView; side: number }) {
  const { wallet } = useWallet();
  const { pool, user, refresh } = useData();
  const toast = useToast();
  const [state, setState] = useState<CreditState | null>(null);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [direction, setDirection] = useState(0);
  const [pending, setPending] = useState(false);
  const ref: MarketRef = { pmMarket: m.pmMarket, listed: m.listed, pm: m.pm };
  const reload = useCallback(async () => {
    if (!wallet) return;
    setState(await readCredit(wallet.publicKey, { pmMarket: m.pmMarket, listed: m.listed, pm: m.pm }, side));
    setError("");
  }, [wallet, m, side]);
  useEffect(() => {
    let active = true;
    const poll = async () => {
      if (!wallet) return;
      try {
        const next = await readCredit(wallet.publicKey, { pmMarket: m.pmMarket, listed: m.listed, pm: m.pm }, side);
        if (active) { setState(next); setError(""); }
      } catch (e) { if (active) setError(explainError(e)); }
    };
    void poll();
    const timer = setInterval(poll, config.pollMs);
    return () => { active = false; clearInterval(timer); };
  }, [wallet, m, side]);
  if (!wallet) return <p className="small muted">Connect a wallet to borrow restricted prediction-market credit.</p>;
  // A transient RPC error (e.g. a 429) keeps the last good state on screen; only
  // a failure before anything loaded blocks the panel.
  if (error && !state) return <div className="notice error" role="alert">Could not load restricted credit: {error}<Button onClick={() => void reload().catch(e => setError(explainError(e)))}>Retry</Button></div>;
  if (!state) return <p className="small muted" role="status">Checking restricted-credit contracts…</p>;
  if (!state.ready) return <div className="notice" role="status">Restricted credit is not initialized on devnet yet. New borrowing is disabled. Existing loans remain available under “Legacy repay”.</div>;
  if (state.closed) return <div className="notice">{state.defaulted ? "This position defaulted. Remaining lender losses were recorded; it cannot borrow or withdraw again." : "Position closed. Its collateral, available profits and escrow rent were returned to your wallet."}</div>;
  const raw = toMicro(amount);
  const walletTokens = user?.tokens.get((side === 1 ? m.pm.yesMint : m.pm.noMint).toBase58()) ?? 0n;
  const health = pool ? loanHealth({ collateral: state.collateral, debtShares: state.debtShares, borrowIndex: pool.borrowIndex, side,
    prices: { yesPrice: m.yesPrice, yesEma: m.yesEma, fairPrice: m.fairPrice }, pm: { resolved: m.pm.resolved, winningSide: m.pm.winningSide }, params: m.params, endTs: m.endTs, now: Math.floor(Date.now() / 1000) }) : null;
  const room = health && health.maxDebt > health.debt ? health.maxDebt - health.debt : 0n;
  const live = !m.state.expired && !m.pm.resolved && !state.settled;
  const busy = pending || !pool;
  const act = async (action: CreditAction, value?: bigint) => {
    if (!pool || pending) return;
    setPending(true);
    try {
      let minimum: bigint | undefined;
      if (action === "trade") {
        const dirs = ["usdcToYes", "usdcToNo", "yesToUsdc", "noToUsdc"] as const;
        const quote = quoteSwap(m.pm, dirs[direction], Number(value));
        minimum = BigInt(minOutput(quote, 100));
        if (minimum <= 0n) throw new Error("Amount is too small to trade.");
      }
      const sig = await sendCredit(wallet, await creditIxs(wallet.publicKey, ref, side, action, pool.vault, { amount: value, direction, minimum }));
      toast({ tone: "success", text: "Restricted-credit action confirmed.", sig });
      await Promise.all([reload(), refresh()]);
      setAmount("");
    } catch (e) { toast({ tone: "error", text: explainError(e) }); }
    finally { setPending(false); }
  };
  return <div className="stack">
    <p className="small muted">Devnet test credit. Borrowed funds stay inside this market. Sales and settlement repay debt before profits can leave.</p>
    <dl className="kv small">
      <dt>Restricted credit</dt><dd>{usdc(state.credit)} restricted rUSDC</dd>
      <dt>Debt</dt><dd>{health ? usdc(health.debt) : "—"} rUSDC</dd>
      <dt>Locked {side === 1 ? "YES" : "NO"}</dt><dd>{usdc(state.collateral)}</dd>
      <dt>Escrow YES / NO</dt><dd>{usdc(state.yes)} / {usdc(state.no)}</dd>
      <dt>Borrowing room</dt><dd>{usdc(room)} rUSDC</dd>
    </dl>
    {!state.exists ? <>
      <p className="xs muted">Open a position, buy collateral using the Trade tab, then lock it here. Opening reserves about 0.025 devnet SOL for accounts.</p>
      <Button disabled={busy || !live} onClick={() => void act("open_position")}>Open restricted position</Button>
    </> : <>
      <AmountInput label="Amount" value={amount} onChange={setAmount} unit="tokens / rUSDC" />
      {live && <>
        <div className="row">
          <Button disabled={busy || raw === 0n || raw > walletTokens} onClick={() => void act("deposit_collateral", raw)}>Lock {side === 1 ? "YES" : "NO"}</Button>
          <Button disabled={busy || raw === 0n || raw > room || m.stale || m.divergenceBlocked || m.paused || ["borrow-closed", "closing"].includes(m.status)} onClick={() => void act("borrow_credit", raw)}>Borrow credit</Button>
        </div>
        <label className="small">Restricted trade
          <select value={direction} onChange={e => setDirection(Number(e.target.value))} disabled={pending}>
            <option value={0}>Buy YES with credit</option><option value={1}>Buy NO with credit</option>
            <option value={2}>Sell escrow YES</option><option value={3}>Sell escrow NO</option>
          </select>
        </label>
        <Button disabled={busy || raw === 0n || raw > (direction < 2 ? state.credit : direction === 2 ? state.yes : state.no) || m.paused} onClick={() => void act("trade", raw)}>Trade in escrow · 1% slippage</Button>
      </>}
      <div className="row">
        <Button disabled={busy || raw === 0n || raw > state.credit} onClick={() => void act("repay_credit", raw)}>Repay with credit</Button>
        <Button disabled={busy || !health || health.debt === 0n || (user?.usdc ?? 0n) < health.debt} onClick={() => void act("repay_wallet", 0xffffffffffffffffn)}>Repay all from wallet</Button>
      </div>
      {m.pm.resolved && !state.settled && <Button disabled={busy} onClick={() => void act("settle")}>Settle market & repay debt</Button>}
      {state.settled && <Button disabled={busy || (state.backing === 0n && state.credit === 0n)} onClick={() => void act("sweep_recovery")}>Recover remaining funds toward debt</Button>}
      <Button disabled={busy || !health || health.debt > 0n} onClick={() => void act("withdraw")}>Close & withdraw collateral / profits</Button>
      {state.settled && health && health.debt > 0n && <p className="small muted">Settlement did not cover the debt. Repay the remainder, or the pool admin must finalize the recovered loss. Withdrawals stay blocked.</p>}
    </>}
    {pending && <p className="xs muted" role="status">Confirm wallet requests. First use may need extra approvals to prepare the transaction lookup table.</p>}
  </div>;
}
