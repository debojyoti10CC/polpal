//! Rugo Markets — borrow USDC against pm-AMM prediction-market positions.
//!
//! Flow: lenders deposit USDC into a pool. The admin lists pm-AMM markets with
//! risk parameters. Borrowers lock YES or NO outcome tokens and borrow USDC up
//! to a time-decaying LTV. A keeper pushes pm-AMM prices; anyone can liquidate
//! unhealthy loans, or any loan still open near expiry, and sell the seized
//! tokens back into the pm-AMM pool in the same transaction.

use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};

pub mod errors;
pub mod math;
pub mod pm_amm;
pub mod state;

use errors::LendError;
use math::*;
use pm_amm::{PmMarketView, SIDE_NO, SIDE_YES};
use state::*;

declare_id!("5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj");
#[program]
pub mod rugo {
    use super::*;

    // ------------------------------------------------------------ pool admin

    pub fn init_pool(ctx: Context<InitPool>, oracle: Pubkey, rates: RateModel) -> Result<()> {
        rates.validate()?;
        let pool = &mut ctx.accounts.pool;
        pool.admin = ctx.accounts.admin.key();
        pool.oracle = oracle;
        pool.usdc_mint = ctx.accounts.usdc_mint.key();
        pool.vault = ctx.accounts.vault.key();
        pool.bump = ctx.bumps.pool;
        pool.vault_bump = ctx.bumps.vault;
        pool.cash = 0;
        pool.reserves = 0;
        pool.total_lender_shares = 0;
        pool.total_debt_shares = 0;
        pool.borrow_index = WAD;
        pool.last_accrual_ts = Clock::get()?.unix_timestamp;
        pool.rates = rates;
        Ok(())
    }

    pub fn set_pool_config(
        ctx: Context<AdminPool>,
        oracle: Pubkey,
        rates: RateModel,
    ) -> Result<()> {
        rates.validate()?;
        let pool = &mut ctx.accounts.pool;
        pool.accrue(Clock::get()?.unix_timestamp)?;
        pool.oracle = oracle;
        pool.rates = rates;
        Ok(())
    }

    /// Permissionless interest accrual (useful for UIs and keepers).
    pub fn accrue(ctx: Context<Accrue>) -> Result<()> {
        ctx.accounts.pool.accrue(Clock::get()?.unix_timestamp)
    }

    // ---------------------------------------------------------------- lenders

    pub fn deposit(ctx: Context<LenderAction>, amount: u64) -> Result<()> {
        require!(amount > 0, LendError::ZeroAmount);
        let pool = &mut ctx.accounts.pool;
        pool.accrue(Clock::get()?.unix_timestamp)?;
        let shares = pool.shares_for_deposit(amount)?;
        require!(shares > 0, LendError::ZeroAmount);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.user_usdc.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.lender.to_account_info(),
                },
            ),
            amount,
        )?;

        pool.cash = pool.cash.checked_add(amount).ok_or(LendError::MathOverflow)?;
        pool.total_lender_shares += shares;

        let pos = &mut ctx.accounts.lender_position;
        if pos.owner == Pubkey::default() {
            pos.owner = ctx.accounts.lender.key();
            pos.pool = pool.key();
            pos.bump = ctx.bumps.lender_position;
        }
        pos.shares += shares;
        Ok(())
    }

    pub fn withdraw(ctx: Context<LenderAction>, shares: u128) -> Result<()> {
        require!(shares > 0, LendError::ZeroAmount);
        let pos = &mut ctx.accounts.lender_position;
        require!(pos.shares >= shares, LendError::InsufficientShares);

        let pool = &mut ctx.accounts.pool;
        pool.accrue(Clock::get()?.unix_timestamp)?;
        let amount = pool.assets_for_shares(shares)?;
        require!(amount > 0, LendError::ZeroAmount);
        require!(
            amount <= pool.cash.saturating_sub(pool.reserves),
            LendError::InsufficientLiquidity
        );

        pos.shares -= shares;
        pool.total_lender_shares -= shares;
        pool.cash -= amount;

        let usdc_mint = pool.usdc_mint;
        let seeds: &[&[u8]] = &[POOL_SEED, usdc_mint.as_ref(), &[pool.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.user_usdc.to_account_info(),
                    authority: pool.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        Ok(())
    }

    // ---------------------------------------------------------------- markets

    pub fn list_market(ctx: Context<ListMarket>, params: RiskParams) -> Result<()> {
        params.validate()?;
        let view = PmMarketView::load(&ctx.accounts.pm_market)?;
        let now = Clock::get()?.unix_timestamp;
        require_keys_eq!(
            view.collateral_mint,
            ctx.accounts.pool.usdc_mint,
            LendError::CollateralMintMismatch
        );
        require_keys_eq!(view.yes_mint, ctx.accounts.yes_mint.key(), LendError::WrongOutcomeMint);
        require_keys_eq!(view.no_mint, ctx.accounts.no_mint.key(), LendError::WrongOutcomeMint);
        require!(!view.resolved, LendError::MarketResolved);
        require!(view.end_ts > now, LendError::MarketResolved);

        let m = &mut ctx.accounts.listed_market;
        m.pool = ctx.accounts.pool.key();
        m.pm_market = ctx.accounts.pm_market.key();
        m.yes_mint = view.yes_mint;
        m.no_mint = view.no_mint;
        m.yes_vault = ctx.accounts.yes_vault.key();
        m.no_vault = ctx.accounts.no_vault.key();
        m.end_ts = view.end_ts;
        m.bump = ctx.bumps.listed_market;
        m.paused = false;
        m.params = params;
        m.yes_price = 0;
        m.yes_ema = 0;
        m.fair_price = 0;
        m.price_ts = 0;
        m.total_debt_shares = 0;
        Ok(())
    }

    pub fn update_market(ctx: Context<UpdateMarket>, params: RiskParams, paused: bool) -> Result<()> {
        params.validate()?;
        let m = &mut ctx.accounts.listed_market;
        m.params = params;
        m.paused = paused;
        Ok(())
    }

    /// Oracle pushes the current pm-AMM YES price and the CoinGecko-derived
    /// fair YES price (both 6 decimals).
    pub fn push_price(ctx: Context<PushPrice>, yes_price: u64, fair_price: u64) -> Result<()> {
        require!(yes_price <= PRICE_ONE, LendError::InvalidPrice);
        require!(fair_price <= PRICE_ONE, LendError::InvalidPrice);
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.listed_market;
        if m.price_ts == 0 {
            m.yes_ema = yes_price;
        } else {
            let a = m.params.ema_alpha_bps as u128;
            let ema = (yes_price as u128 * a + m.yes_ema as u128 * (BPS - a)) / BPS;
            m.yes_ema = to_u64(ema)?;
        }
        m.yes_price = yes_price;
        m.fair_price = fair_price;
        m.price_ts = now;
        emit!(PricePushed {
            listed_market: m.key(),
            yes_price,
            yes_ema: m.yes_ema,
            fair_price,
            ts: now,
        });
        Ok(())
    }

    // -------------------------------------------------------------- borrowers

    pub fn deposit_collateral(ctx: Context<DepositCollateral>, side: u8, amount: u64) -> Result<()> {
        require!(amount > 0, LendError::ZeroAmount);
        require!(side == SIDE_YES || side == SIDE_NO, LendError::InvalidSide);
        let m = &ctx.accounts.listed_market;
        require!(!m.paused, LendError::MarketPaused);
        let view = PmMarketView::load(&ctx.accounts.pm_market)?;
        require!(!view.resolved, LendError::MarketResolved);
        require_keys_eq!(
            ctx.accounts.collateral_vault.key(),
            m.vault_for_side(side)?,
            LendError::WrongOutcomeMint
        );
        require_keys_eq!(
            ctx.accounts.user_token.mint,
            view.mint_for_side(side)?,
            LendError::WrongOutcomeMint
        );

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.user_token.to_account_info(),
                    to: ctx.accounts.collateral_vault.to_account_info(),
                    authority: ctx.accounts.owner.to_account_info(),
                },
            ),
            amount,
        )?;

        let loan = &mut ctx.accounts.loan;
        if loan.owner == Pubkey::default() {
            loan.owner = ctx.accounts.owner.key();
            loan.listed_market = m.key();
            loan.side = side;
            loan.bump = ctx.bumps.loan;
        }
        loan.collateral = loan.collateral.checked_add(amount).ok_or(LendError::MathOverflow)?;
        Ok(())
    }

    pub fn withdraw_collateral(ctx: Context<WithdrawCollateral>, amount: u64) -> Result<()> {
        require!(amount > 0, LendError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let pool = &mut ctx.accounts.pool;
        pool.accrue(now)?;

        let loan = &mut ctx.accounts.loan;
        require!(loan.collateral >= amount, LendError::InsufficientCollateral);
        let remaining = loan.collateral - amount;

        let debt = debt_from_shares(loan.debt_shares, pool.borrow_index)?;
        let m = &ctx.accounts.listed_market;
        if debt > 0 {
            let view = PmMarketView::load(&ctx.accounts.pm_market)?;
            m.require_no_divergence(&view, now)?;
            let price = m.collateral_price(&view, loan.side, now)?;
            let max_debt = collateral_value(remaining, price)? * m.effective_max_ltv_bps(now) / BPS;
            require!(debt as u128 <= max_debt, LendError::ExceedsLtv);
        }
        loan.collateral = remaining;

        transfer_collateral_out(
            m,
            &ctx.accounts.collateral_vault,
            &ctx.accounts.user_token,
            &ctx.accounts.token_program,
            amount,
        )
    }

    pub fn borrow(ctx: Context<Borrow>, amount: u64) -> Result<()> {
        require!(amount > 0, LendError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let m = &mut ctx.accounts.listed_market;
        require!(!m.paused, LendError::MarketPaused);
        require!(now < m.borrow_cutoff_ts(), LendError::BorrowCutoff);

        let view = PmMarketView::load(&ctx.accounts.pm_market)?;
        require!(!view.resolved, LendError::MarketResolved);
        m.require_no_divergence(&view, now)?;

        let pool = &mut ctx.accounts.pool;
        pool.accrue(now)?;
        require!(
            amount <= pool.cash.saturating_sub(pool.reserves),
            LendError::InsufficientLiquidity
        );

        let loan = &mut ctx.accounts.loan;
        let price = m.collateral_price(&view, loan.side, now)?;
        let new_shares = shares_for_borrow(amount, pool.borrow_index)?;
        let new_debt = debt_from_shares(loan.debt_shares + new_shares, pool.borrow_index)?;
        let max_debt =
            collateral_value(loan.collateral, price)? * m.effective_max_ltv_bps(now) / BPS;
        require!(new_debt as u128 <= max_debt, LendError::ExceedsLtv);

        let market_debt = debt_from_shares(m.total_debt_shares + new_shares, pool.borrow_index)?;
        require!(market_debt <= m.params.debt_ceiling, LendError::DebtCeiling);

        loan.debt_shares += new_shares;
        m.total_debt_shares += new_shares;
        pool.total_debt_shares += new_shares;
        pool.cash -= amount;

        let usdc_mint = pool.usdc_mint;
        let seeds: &[&[u8]] = &[POOL_SEED, usdc_mint.as_ref(), &[pool.bump]];
        token::transfer(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.vault.to_account_info(),
                    to: ctx.accounts.user_usdc.to_account_info(),
                    authority: pool.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;

        emit!(Borrowed {
            loan: loan.key(),
            owner: loan.owner,
            amount,
            debt: new_debt,
        });
        Ok(())
    }

    /// Repay debt. Anyone may repay any loan. Pass u64::MAX to repay in full.
    pub fn repay(ctx: Context<Repay>, amount: u64) -> Result<()> {
        require!(amount > 0, LendError::ZeroAmount);
        let pool = &mut ctx.accounts.pool;
        pool.accrue(Clock::get()?.unix_timestamp)?;

        let loan = &mut ctx.accounts.loan;
        let m = &mut ctx.accounts.listed_market;
        let debt = debt_from_shares(loan.debt_shares, pool.borrow_index)?;
        require!(debt > 0, LendError::NoDebt);

        let (paid, burned) = repay_amounts(amount, debt, loan.debt_shares, pool.borrow_index)?;

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.payer_usdc.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.payer.to_account_info(),
                },
            ),
            paid,
        )?;

        burn_debt(pool, m, loan, burned);
        pool.cash = pool.cash.checked_add(paid).ok_or(LendError::MathOverflow)?;

        emit!(Repaid {
            loan: loan.key(),
            payer: ctx.accounts.payer.key(),
            amount: paid,
            debt: debt_from_shares(loan.debt_shares, pool.borrow_index)?,
        });
        Ok(())
    }

    /// Repay part of an unhealthy (or expiring) loan and seize collateral at a
    /// discount. The liquidator usually sells the seized tokens on pm-AMM in
    /// the same transaction.
    pub fn liquidate(ctx: Context<Liquidate>, repay_amount: u64, min_seize: u64) -> Result<()> {
        require!(repay_amount > 0, LendError::ZeroAmount);
        let now = Clock::get()?.unix_timestamp;
        let pool = &mut ctx.accounts.pool;
        pool.accrue(now)?;

        let m = &mut ctx.accounts.listed_market;
        let loan = &mut ctx.accounts.loan;
        let view = PmMarketView::load(&ctx.accounts.pm_market)?;
        require_keys_eq!(
            ctx.accounts.liquidator_token.mint,
            view.mint_for_side(loan.side)?,
            LendError::WrongOutcomeMint
        );

        let debt = debt_from_shares(loan.debt_shares, pool.borrow_index)?;
        require!(debt > 0, LendError::NoDebt);

        let price = m.collateral_price(&view, loan.side, now)?;
        let value = collateral_value(loan.collateral, price)?;
        let weighted = value * m.params.liq_threshold_bps as u128 / BPS;
        let forced = m.forced_close(now, &view);
        require!(forced || weighted < debt as u128, LendError::LoanHealthy);

        // Full close when forced or deeply unhealthy (health < 0.95); else close factor.
        let deep = weighted * 100 < debt as u128 * 95;
        let max_repay = if forced || deep {
            debt
        } else {
            to_u64(debt as u128 * m.params.close_factor_bps as u128 / BPS)?.max(1)
        };
        let (paid, burned) = repay_amounts(
            repay_amount.min(max_repay),
            debt,
            loan.debt_shares,
            pool.borrow_index,
        )?;

        // Collateral seized = paid * (1 + bonus) / price, capped at the loan's collateral.
        let seize = if price == 0 {
            loan.collateral
        } else {
            let with_bonus = paid as u128 * (BPS + m.params.liq_bonus_bps as u128) / BPS;
            to_u64(mul_div_floor(with_bonus, PRICE_ONE as u128, price as u128)?)?
                .min(loan.collateral)
        };
        require!(seize >= min_seize, LendError::SlippageExceeded);

        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.liquidator_usdc.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.liquidator.to_account_info(),
                },
            ),
            paid,
        )?;

        burn_debt(pool, m, loan, burned);
        pool.cash = pool.cash.checked_add(paid).ok_or(LendError::MathOverflow)?;
        loan.collateral -= seize;

        if seize > 0 {
            transfer_collateral_out(
                m,
                &ctx.accounts.collateral_vault,
                &ctx.accounts.liquidator_token,
                &ctx.accounts.token_program,
                seize,
            )?;
        }

        emit!(Liquidated {
            loan: loan.key(),
            liquidator: ctx.accounts.liquidator.key(),
            repaid: paid,
            seized: seize,
            price,
            forced,
        });
        Ok(())
    }

    /// Redeem all resolved collateral and escrowed outcomes, repaying debt before
    /// leaving any surplus in the owner's backing account. No price/oracle needed.
    pub fn settle_resolved_loan(mut ctx: Context<SettleResolvedLoan>) -> Result<()> {
        let a = &mut ctx.accounts;
        let view = PmMarketView::load(&a.pm_market)?;
        require!(view.resolved, LendError::NotBadDebt);
        a.pool.accrue(Clock::get()?.unix_timestamp)?;
        let amount = a.loan.collateral;
        let destination = if a.loan.side == SIDE_YES { &a.user_yes } else { &a.user_no };
        if amount > 0 {
            transfer_collateral_out(&a.listed_market, &a.collateral_vault, destination, &a.token_program, amount)?;
        }
        a.loan.collateral = 0;
        a.user_yes.reload()?;
        a.user_no.reload()?;
        let before = a.user_usdc.amount;
        if a.user_yes.amount > 0 || a.user_no.amount > 0 {
            // pm-AMM claim burns BOTH complete balances and closes outcome accounts.
            let mut data = vec![161, 215, 24, 59, 14, 236, 242, 221];
            data.extend_from_slice(&0u64.to_le_bytes());
            let mut infos = vec![a.owner.to_account_info(), a.pm_market.to_account_info(), a.usdc_mint.to_account_info(),
                a.yes_mint.to_account_info(), a.no_mint.to_account_info(), a.pm_vault.to_account_info(),
                a.user_yes.to_account_info(), a.user_no.to_account_info(), a.user_usdc.to_account_info(), a.token_program.to_account_info()];
            let metas = infos.iter().enumerate().map(|(i, info)| {
                if i == 1 || i == 2 || i == 9 { anchor_lang::solana_program::instruction::AccountMeta::new_readonly(*info.key, false) }
                else { anchor_lang::solana_program::instruction::AccountMeta::new(*info.key, i == 0) }
            }).collect();
            infos.push(a.pm_program.to_account_info());
            anchor_lang::solana_program::program::invoke(&anchor_lang::solana_program::instruction::Instruction {
                program_id: pm_amm::PM_AMM_PROGRAM_ID, accounts: metas, data,
            }, &infos)?;
        }
        a.user_usdc.reload()?;
        let payout = a.user_usdc.amount.checked_sub(before).ok_or(LendError::MathOverflow)?;
        let debt = debt_from_shares(a.loan.debt_shares, a.pool.borrow_index)?;
        if payout > 0 && debt > 0 {
            let (paid, burned) = repay_amounts(payout, debt, a.loan.debt_shares, a.pool.borrow_index)?;
            token::transfer(CpiContext::new(a.token_program.key(), Transfer {
                from: a.user_usdc.to_account_info(), to: a.vault.to_account_info(), authority: a.owner.to_account_info(),
            }), paid)?;
            burn_debt(&mut a.pool, &mut a.listed_market, &mut a.loan, burned);
            a.pool.cash = a.pool.cash.checked_add(paid).ok_or(LendError::MathOverflow)?;
            emit!(Repaid { loan: a.loan.key(), payer: a.owner.key(), amount: paid,
                debt: debt_from_shares(a.loan.debt_shares, a.pool.borrow_index)? });
        }
        Ok(())
    }

    /// Admin removes debt that can never be repaid: the loan has no collateral
    /// left, or its side lost at resolution. Lenders absorb the loss.
    pub fn write_off_bad_debt(ctx: Context<WriteOff>) -> Result<()> {
        // PDA-owned loans may hold additional recovery assets in another program.
        // Their controlling program must explicitly consent after sweeping escrow.
        require!(ctx.accounts.loan.owner.is_on_curve() || ctx.remaining_accounts.iter().any(|a|
            a.key() == ctx.accounts.loan.owner && a.is_signer), LendError::Unauthorized);
        let pool = &mut ctx.accounts.pool;
        pool.accrue(Clock::get()?.unix_timestamp)?;
        let m = &mut ctx.accounts.listed_market;
        let loan = &mut ctx.accounts.loan;
        let view = PmMarketView::load(&ctx.accounts.pm_market)?;

        let lost = view.resolved && view.winning_side != loan.side;
        require!(loan.collateral == 0 || lost, LendError::NotBadDebt);
        let debt = debt_from_shares(loan.debt_shares, pool.borrow_index)?;
        require!(debt > 0, LendError::NoDebt);

        let shares = loan.debt_shares;
        burn_debt(pool, m, loan, shares);
        emit!(BadDebtWrittenOff {
            loan: loan.key(),
            amount: debt,
        });
        Ok(())
    }
}

// -------------------------------------------------------------------- helpers

/// Returns (USDC actually paid, debt shares burned).
fn repay_amounts(amount: u64, debt: u64, shares: u128, index: u128) -> Result<(u64, u128)> {
    if amount >= debt {
        Ok((debt, shares))
    } else {
        let burned = shares_for_repay(amount, index)?.min(shares);
        Ok((amount, burned))
    }
}

fn burn_debt(pool: &mut Pool, m: &mut ListedMarket, loan: &mut Loan, shares: u128) {
    loan.debt_shares -= shares;
    m.total_debt_shares = m.total_debt_shares.saturating_sub(shares);
    pool.total_debt_shares = pool.total_debt_shares.saturating_sub(shares);
}

fn transfer_collateral_out<'info>(
    m: &Account<'info, ListedMarket>,
    from: &Account<'info, TokenAccount>,
    to: &Account<'info, TokenAccount>,
    token_program: &Program<'info, Token>,
    amount: u64,
) -> Result<()> {
    let seeds: &[&[u8]] = &[MARKET_SEED, m.pool.as_ref(), m.pm_market.as_ref(), &[m.bump]];
    token::transfer(
        CpiContext::new_with_signer(
            token_program.key(),
            Transfer {
                from: from.to_account_info(),
                to: to.to_account_info(),
                authority: m.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )
}

// ------------------------------------------------------------------- accounts

#[derive(Accounts)]
pub struct InitPool<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = admin,
        space = 8 + Pool::INIT_SPACE,
        seeds = [POOL_SEED, usdc_mint.key().as_ref()],
        bump
    )]
    pub pool: Account<'info, Pool>,
    #[account(
        init,
        payer = admin,
        seeds = [VAULT_SEED, pool.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = pool
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct AdminPool<'info> {
    pub admin: Signer<'info>,
    #[account(mut, has_one = admin @ LendError::Unauthorized)]
    pub pool: Account<'info, Pool>,
}

#[derive(Accounts)]
pub struct Accrue<'info> {
    #[account(mut)]
    pub pool: Account<'info, Pool>,
}

#[derive(Accounts)]
pub struct LenderAction<'info> {
    #[account(mut)]
    pub lender: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = lender,
        space = 8 + LenderPosition::INIT_SPACE,
        seeds = [LENDER_SEED, pool.key().as_ref(), lender.key().as_ref()],
        bump
    )]
    pub lender_position: Account<'info, LenderPosition>,
    #[account(
        mut,
        constraint = user_usdc.mint == pool.usdc_mint @ LendError::CollateralMintMismatch,
        constraint = user_usdc.owner == lender.key() @ LendError::Unauthorized
    )]
    pub user_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ListMarket<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(has_one = admin @ LendError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    /// CHECK: validated in the handler by owner + discriminator (pm-AMM Market).
    pub pm_market: UncheckedAccount<'info>,
    pub yes_mint: Account<'info, Mint>,
    pub no_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = admin,
        space = 8 + ListedMarket::INIT_SPACE,
        seeds = [MARKET_SEED, pool.key().as_ref(), pm_market.key().as_ref()],
        bump
    )]
    pub listed_market: Box<Account<'info, ListedMarket>>,
    #[account(
        init,
        payer = admin,
        seeds = [COLLATERAL_SEED, listed_market.key().as_ref(), yes_mint.key().as_ref()],
        bump,
        token::mint = yes_mint,
        token::authority = listed_market
    )]
    pub yes_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        init,
        payer = admin,
        seeds = [COLLATERAL_SEED, listed_market.key().as_ref(), no_mint.key().as_ref()],
        bump,
        token::mint = no_mint,
        token::authority = listed_market
    )]
    pub no_vault: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateMarket<'info> {
    pub admin: Signer<'info>,
    #[account(has_one = admin @ LendError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    #[account(mut, has_one = pool)]
    pub listed_market: Account<'info, ListedMarket>,
}

#[derive(Accounts)]
pub struct PushPrice<'info> {
    pub oracle: Signer<'info>,
    #[account(has_one = oracle @ LendError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    #[account(mut, has_one = pool)]
    pub listed_market: Account<'info, ListedMarket>,
}

#[derive(Accounts)]
#[instruction(side: u8)]
pub struct DepositCollateral<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    pub pool: Account<'info, Pool>,
    #[account(has_one = pool, has_one = pm_market)]
    pub listed_market: Account<'info, ListedMarket>,
    /// CHECK: address checked against listed_market.pm_market; parsed in handler.
    pub pm_market: UncheckedAccount<'info>,
    #[account(
        init_if_needed,
        payer = owner,
        space = 8 + Loan::INIT_SPACE,
        seeds = [LOAN_SEED, listed_market.key().as_ref(), owner.key().as_ref(), &[side]],
        bump
    )]
    pub loan: Account<'info, Loan>,
    #[account(mut)]
    pub collateral_vault: Account<'info, TokenAccount>,
    #[account(mut, constraint = user_token.owner == owner.key() @ LendError::Unauthorized)]
    pub user_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct WithdrawCollateral<'info> {
    pub owner: Signer<'info>,
    #[account(mut)]
    pub pool: Account<'info, Pool>,
    #[account(has_one = pool, has_one = pm_market)]
    pub listed_market: Account<'info, ListedMarket>,
    /// CHECK: address checked against listed_market.pm_market; parsed in handler.
    pub pm_market: UncheckedAccount<'info>,
    #[account(mut, has_one = owner @ LendError::Unauthorized, has_one = listed_market)]
    pub loan: Account<'info, Loan>,
    #[account(
        mut,
        constraint = collateral_vault.key() == listed_market.vault_for_side(loan.side)? @ LendError::WrongOutcomeMint
    )]
    pub collateral_vault: Account<'info, TokenAccount>,
    #[account(mut, constraint = user_token.owner == owner.key() @ LendError::Unauthorized)]
    pub user_token: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Borrow<'info> {
    pub owner: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, has_one = pool, has_one = pm_market)]
    pub listed_market: Account<'info, ListedMarket>,
    /// CHECK: address checked against listed_market.pm_market; parsed in handler.
    pub pm_market: UncheckedAccount<'info>,
    #[account(mut, has_one = owner @ LendError::Unauthorized, has_one = listed_market)]
    pub loan: Account<'info, Loan>,
    #[account(
        mut,
        constraint = user_usdc.mint == pool.usdc_mint @ LendError::CollateralMintMismatch
    )]
    pub user_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Repay<'info> {
    pub payer: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, has_one = pool)]
    pub listed_market: Account<'info, ListedMarket>,
    #[account(mut, has_one = listed_market)]
    pub loan: Account<'info, Loan>,
    #[account(
        mut,
        constraint = payer_usdc.mint == pool.usdc_mint @ LendError::CollateralMintMismatch,
        constraint = payer_usdc.owner == payer.key() @ LendError::Unauthorized
    )]
    pub payer_usdc: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct Liquidate<'info> {
    pub liquidator: Signer<'info>,
    #[account(mut, has_one = vault)]
    pub pool: Account<'info, Pool>,
    #[account(mut)]
    pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, has_one = pool, has_one = pm_market)]
    pub listed_market: Box<Account<'info, ListedMarket>>,
    /// CHECK: address checked against listed_market.pm_market; parsed in handler.
    pub pm_market: UncheckedAccount<'info>,
    #[account(mut, has_one = listed_market)]
    pub loan: Account<'info, Loan>,
    #[account(
        mut,
        constraint = collateral_vault.key() == listed_market.vault_for_side(loan.side)? @ LendError::WrongOutcomeMint
    )]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(
        mut,
        constraint = liquidator_usdc.mint == pool.usdc_mint @ LendError::CollateralMintMismatch,
        constraint = liquidator_usdc.owner == liquidator.key() @ LendError::Unauthorized
    )]
    pub liquidator_usdc: Box<Account<'info, TokenAccount>>,
    #[account(mut)]
    pub liquidator_token: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct SettleResolvedLoan<'info> {
    #[account(mut)] pub owner: Signer<'info>,
    #[account(mut, has_one = vault, has_one = usdc_mint)] pub pool: Box<Account<'info, Pool>>,
    #[account(mut)] pub vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, has_one = pool, has_one = pm_market)] pub listed_market: Box<Account<'info, ListedMarket>>,
    /// CHECK: pinned by listed_market and parsed in handler.
    pub pm_market: UncheckedAccount<'info>,
    #[account(mut, has_one = owner, has_one = listed_market)] pub loan: Box<Account<'info, Loan>>,
    #[account(mut, constraint = collateral_vault.key() == listed_market.vault_for_side(loan.side)?)] pub collateral_vault: Box<Account<'info, TokenAccount>>,
    pub usdc_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = listed_market.yes_mint)] pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = listed_market.no_mint)] pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: validated against the market by pm-AMM claim CPI.
    #[account(mut)] pub pm_vault: UncheckedAccount<'info>,
    #[account(mut, token::mint = yes_mint, token::authority = owner)] pub user_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = no_mint, token::authority = owner)] pub user_no: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = usdc_mint, token::authority = owner)] pub user_usdc: Box<Account<'info, TokenAccount>>,
    /// CHECK: fixed executable external program.
    #[account(address = pm_amm::PM_AMM_PROGRAM_ID, executable)] pub pm_program: UncheckedAccount<'info>,
    pub token_program: Program<'info, Token>,
}

#[derive(Accounts)]
pub struct WriteOff<'info> {
    pub admin: Signer<'info>,
    #[account(mut, has_one = admin @ LendError::Unauthorized)]
    pub pool: Account<'info, Pool>,
    #[account(mut, has_one = pool, has_one = pm_market)]
    pub listed_market: Account<'info, ListedMarket>,
    /// CHECK: address checked against listed_market.pm_market; parsed in handler.
    pub pm_market: UncheckedAccount<'info>,
    #[account(mut, has_one = listed_market)]
    pub loan: Account<'info, Loan>,
}
