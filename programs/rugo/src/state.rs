use anchor_lang::prelude::*;

use crate::errors::LendError;
use crate::math::*;
use crate::pm_amm::{PmMarketView, SIDE_NO, SIDE_YES};

pub const POOL_SEED: &[u8] = b"pool";
pub const VAULT_SEED: &[u8] = b"vault";
pub const MARKET_SEED: &[u8] = b"market";
pub const COLLATERAL_SEED: &[u8] = b"collateral";
pub const LOAN_SEED: &[u8] = b"loan";
pub const LENDER_SEED: &[u8] = b"lender";

/// Utilization-based (kinked) borrow-rate model. All values in basis points per year.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, InitSpace)]
pub struct RateModel {
    pub base_bps: u32,
    pub slope1_bps: u32,
    pub slope2_bps: u32,
    pub optimal_util_bps: u32,
    pub reserve_factor_bps: u32,
}

impl RateModel {
    pub fn validate(&self) -> Result<()> {
        require!(
            self.optimal_util_bps > 0 && self.optimal_util_bps < BPS as u32,
            LendError::InvalidParams
        );
        require!(self.reserve_factor_bps <= BPS as u32, LendError::InvalidParams);
        Ok(())
    }

    /// Annual borrow rate in bps for a utilization in bps.
    pub fn borrow_rate_bps(&self, util_bps: u128) -> u128 {
        let base = self.base_bps as u128;
        let s1 = self.slope1_bps as u128;
        let s2 = self.slope2_bps as u128;
        let opt = self.optimal_util_bps as u128;
        if util_bps <= opt {
            base + s1 * util_bps / opt
        } else {
            base + s1 + s2 * (util_bps - opt) / (BPS - opt)
        }
    }
}

/// One USDC lending pool.
#[account]
#[derive(InitSpace)]
pub struct Pool {
    pub admin: Pubkey,
    /// Key allowed to push pm-AMM prices.
    pub oracle: Pubkey,
    pub usdc_mint: Pubkey,
    pub vault: Pubkey,
    pub bump: u8,
    pub vault_bump: u8,
    /// USDC held in the vault, tracked internally (donations are ignored).
    pub cash: u64,
    /// Protocol share of accrued interest. Part of `cash` once repaid.
    pub reserves: u64,
    pub total_lender_shares: u128,
    pub total_debt_shares: u128,
    /// Borrow index, WAD-scaled. Starts at 1.0.
    pub borrow_index: u128,
    pub last_accrual_ts: i64,
    pub rates: RateModel,
}

impl Pool {
    pub fn total_debt(&self) -> Result<u64> {
        debt_from_shares(self.total_debt_shares, self.borrow_index)
    }

    /// Value owned by lenders: cash + outstanding debt - protocol reserves.
    pub fn lender_assets(&self) -> Result<u128> {
        let assets = (self.cash as u128)
            .checked_add(self.total_debt()? as u128)
            .ok_or(LendError::MathOverflow)?;
        Ok(assets.saturating_sub(self.reserves as u128))
    }

    pub fn utilization_bps(&self) -> Result<u128> {
        let debt = self.total_debt()? as u128;
        let denom = (self.cash as u128) + debt;
        if denom == 0 {
            return Ok(0);
        }
        Ok(debt * BPS / denom)
    }

    /// Accrue interest from `last_accrual_ts` to `now`.
    pub fn accrue(&mut self, now: i64) -> Result<()> {
        let dt = now.saturating_sub(self.last_accrual_ts);
        if dt <= 0 {
            return Ok(());
        }
        self.last_accrual_ts = now;
        if self.total_debt_shares == 0 {
            return Ok(());
        }
        let debt_before = self.total_debt()?;
        let rate_bps = self.rates.borrow_rate_bps(self.utilization_bps()?);
        // index += index * rate * dt / (BPS * YEAR)
        let delta = mul_div_floor(
            self.borrow_index,
            rate_bps * dt as u128,
            BPS * SECONDS_PER_YEAR,
        )?;
        self.borrow_index = self
            .borrow_index
            .checked_add(delta)
            .ok_or(LendError::MathOverflow)?;
        let debt_after = self.total_debt()?;
        let interest = debt_after.saturating_sub(debt_before) as u128;
        let to_reserves = interest * self.rates.reserve_factor_bps as u128 / BPS;
        self.reserves = self
            .reserves
            .checked_add(to_u64(to_reserves)?)
            .ok_or(LendError::MathOverflow)?;
        Ok(())
    }

    pub fn shares_for_deposit(&self, amount: u64) -> Result<u128> {
        mul_div_floor(
            amount as u128,
            self.total_lender_shares + VIRTUAL_SHARES,
            self.lender_assets()? + VIRTUAL_ASSETS,
        )
    }

    pub fn assets_for_shares(&self, shares: u128) -> Result<u64> {
        to_u64(mul_div_floor(
            shares,
            self.lender_assets()? + VIRTUAL_ASSETS,
            self.total_lender_shares + VIRTUAL_SHARES,
        )?)
    }
}

/// Per-market risk parameters, set by the admin at listing.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, InitSpace)]
pub struct RiskParams {
    pub max_ltv_bps: u16,
    pub liq_threshold_bps: u16,
    pub liq_bonus_bps: u16,
    pub close_factor_bps: u16,
    pub ema_alpha_bps: u16,
    /// Max allowed gap between pm-AMM spot and the CoinGecko fair price
    /// (bps of 1 USDC) before borrowing and collateral withdrawal pause.
    pub max_divergence_bps: u16,
    /// LTV falls linearly to 0 over this window, ending at the borrow cutoff.
    pub ltv_ramp_secs: i64,
    /// No new borrowing after `end_ts - borrow_cutoff_secs`.
    pub borrow_cutoff_secs: i64,
    /// Any loan still open after `end_ts - close_buffer_secs` can be liquidated.
    pub close_buffer_secs: i64,
    pub max_staleness_secs: i64,
    /// Max total debt (USDC, 6 decimals) for this market.
    pub debt_ceiling: u64,
}

impl RiskParams {
    pub fn validate(&self) -> Result<()> {
        let bps = BPS as u16;
        require!(self.max_ltv_bps > 0, LendError::InvalidParams);
        require!(
            self.max_ltv_bps < self.liq_threshold_bps && self.liq_threshold_bps < bps,
            LendError::InvalidParams
        );
        // A liquidation must leave the loan with collateral >= debt at the threshold:
        // threshold * (1 + bonus) < 1
        require!(
            (self.liq_threshold_bps as u128) * (BPS + self.liq_bonus_bps as u128) < BPS * BPS,
            LendError::InvalidParams
        );
        require!(
            self.close_factor_bps > 0 && self.close_factor_bps <= bps,
            LendError::InvalidParams
        );
        require!(
            self.ema_alpha_bps > 0 && self.ema_alpha_bps <= bps,
            LendError::InvalidParams
        );
        require!(
            self.max_divergence_bps > 0 && self.max_divergence_bps <= bps,
            LendError::InvalidParams
        );
        require!(
            self.ltv_ramp_secs >= 0
                && self.borrow_cutoff_secs >= 0
                && self.close_buffer_secs >= 0
                && self.max_staleness_secs > 0
                && self.close_buffer_secs <= self.borrow_cutoff_secs,
            LendError::InvalidParams
        );
        Ok(())
    }
}

/// A pm-AMM market accepted as collateral.
#[account]
#[derive(InitSpace)]
pub struct ListedMarket {
    pub pool: Pubkey,
    pub pm_market: Pubkey,
    pub yes_mint: Pubkey,
    pub no_mint: Pubkey,
    pub yes_vault: Pubkey,
    pub no_vault: Pubkey,
    pub end_ts: i64,
    pub bump: u8,
    pub paused: bool,
    pub params: RiskParams,
    /// Last pushed YES price, 6 decimals (1_000_000 = 1 USDC).
    pub yes_price: u64,
    /// EMA of pushed YES prices, 6 decimals.
    pub yes_ema: u64,
    /// CoinGecko-derived fair YES price, 6 decimals:
    /// Φ((ln(S/K) − σ²T/2) / (σ√T)), computed off-chain by the keeper.
    pub fair_price: u64,
    pub price_ts: i64,
    pub total_debt_shares: u128,
}

impl ListedMarket {
    pub fn borrow_cutoff_ts(&self) -> i64 {
        self.end_ts.saturating_sub(self.params.borrow_cutoff_secs)
    }

    /// Max LTV right now, after the time ramp.
    pub fn effective_max_ltv_bps(&self, now: i64) -> u128 {
        let cutoff = self.borrow_cutoff_ts();
        if now >= cutoff {
            return 0;
        }
        let max = self.params.max_ltv_bps as u128;
        let ramp = self.params.ltv_ramp_secs;
        if ramp == 0 || now <= cutoff - ramp {
            return max;
        }
        max * (cutoff - now) as u128 / ramp as u128
    }

    /// True when every open loan may be closed by a liquidator, healthy or not.
    pub fn forced_close(&self, now: i64, view: &PmMarketView) -> bool {
        view.resolved || now >= self.end_ts.saturating_sub(self.params.close_buffer_secs)
    }

    pub fn vault_for_side(&self, side: u8) -> Result<Pubkey> {
        match side {
            SIDE_YES => Ok(self.yes_vault),
            SIDE_NO => Ok(self.no_vault),
            _ => err!(LendError::InvalidSide),
        }
    }

    /// Conservative collateral price for one outcome token, 6 decimals.
    /// Resolved markets use the settled value (1 or 0). Otherwise the pushed
    /// prices must be fresh; YES uses min(spot, ema, fair) and NO uses
    /// 1 - max(spot, ema, fair). The fair price can only lower collateral value.
    pub fn collateral_price(&self, view: &PmMarketView, side: u8, now: i64) -> Result<u64> {
        if view.resolved {
            return Ok(if view.winning_side == side { PRICE_ONE } else { 0 });
        }
        self.require_fresh(now)?;
        let low = self.yes_price.min(self.yes_ema).min(self.fair_price);
        let high = self.yes_price.max(self.yes_ema).max(self.fair_price);
        match side {
            SIDE_YES => Ok(low),
            SIDE_NO => Ok(PRICE_ONE - high),
            _ => err!(LendError::InvalidSide),
        }
    }

    fn require_fresh(&self, now: i64) -> Result<()> {
        require!(self.price_ts > 0, LendError::StalePrice);
        require!(
            now.saturating_sub(self.price_ts) <= self.params.max_staleness_secs,
            LendError::StalePrice
        );
        Ok(())
    }

    /// Block new risk (borrow, collateral withdrawal with debt) while the
    /// pm-AMM pool price and the CoinGecko fair price disagree too much:
    /// that gap is the signature of pool-price manipulation.
    pub fn require_no_divergence(&self, view: &PmMarketView, now: i64) -> Result<()> {
        if view.resolved {
            return Ok(());
        }
        self.require_fresh(now)?;
        let gap = self.yes_price.abs_diff(self.fair_price) as u128;
        let gap_bps = gap * BPS / PRICE_ONE as u128;
        require!(
            gap_bps <= self.params.max_divergence_bps as u128,
            LendError::PriceDivergence
        );
        Ok(())
    }
}

/// One isolated loan: (owner, market, side).
#[account]
#[derive(InitSpace)]
pub struct Loan {
    pub owner: Pubkey,
    pub listed_market: Pubkey,
    /// 1 = YES, 2 = NO
    pub side: u8,
    pub bump: u8,
    /// Outcome tokens locked, 6 decimals.
    pub collateral: u64,
    /// Debt in pool shares; debt = shares * borrow_index / WAD.
    pub debt_shares: u128,
}

#[account]
#[derive(InitSpace)]
pub struct LenderPosition {
    pub owner: Pubkey,
    pub pool: Pubkey,
    pub bump: u8,
    pub shares: u128,
}

// ---------------------------------------------------------------- events

#[event]
pub struct PricePushed {
    pub listed_market: Pubkey,
    pub yes_price: u64,
    pub yes_ema: u64,
    pub fair_price: u64,
    pub ts: i64,
}

#[event]
pub struct Borrowed {
    pub loan: Pubkey,
    pub owner: Pubkey,
    pub amount: u64,
    pub debt: u64,
}

#[event]
pub struct Repaid {
    pub loan: Pubkey,
    pub payer: Pubkey,
    pub amount: u64,
    pub debt: u64,
}

#[event]
pub struct Liquidated {
    pub loan: Pubkey,
    pub liquidator: Pubkey,
    pub repaid: u64,
    pub seized: u64,
    pub price: u64,
    pub forced: bool,
}

#[event]
pub struct BadDebtWrittenOff {
    pub loan: Pubkey,
    pub amount: u64,
}
