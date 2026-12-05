//! Isolated restricted-credit adapter. Never gives the borrower a PDA signature.
//! Resolved payouts repay debt before withdrawal; losses require an empty-escrow sweep.
use anchor_lang::prelude::*;
use anchor_lang::solana_program::{
    instruction::{AccountMeta, Instruction},
    program::invoke_signed,
};
use anchor_spl::token::{self, Mint, Token, TokenAccount, Transfer};
use polylend::{
    pm_amm::{PmMarketView, PM_AMM_PROGRAM_ID},
    state::{ListedMarket, Pool},
};
use restricted_usdc::program::RestrictedUsdc;

declare_id!("BZFi63oBcx3tN9aSWWAVyF6zAYNC3XWxYtCaugeZ9uFc");

#[program]
pub mod prediction_credit {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        ctx.accounts.config.set_inner(Config {
            pool: ctx.accounts.pool.key(),
            backing_mint: ctx.accounts.backing_mint.key(),
            bump: ctx.bumps.config,
            authority_bump: ctx.bumps.authority,
        });
        // The wrapper uses its signer as rent payer. Keep this PDA system-owned.
        fund(
            &ctx.accounts.admin,
            &ctx.accounts.authority,
            &ctx.accounts.system_program,
            20_000_000,
        )?;
        let key = ctx.accounts.config.key();
        let seeds: &[&[u8]] = &[
            b"authority",
            key.as_ref(),
            &[ctx.accounts.config.authority_bump],
        ];
        restricted_usdc::cpi::initialize(CpiContext::new_with_signer(
            ctx.accounts.wrapper_program.key(),
            restricted_usdc::cpi::accounts::Initialize {
                authority: ctx.accounts.authority.to_account_info(),
                backing_mint: ctx.accounts.backing_mint.to_account_info(),
                config: ctx.accounts.wrapper_config.to_account_info(),
                wrapped_mint: ctx.accounts.wrapped_mint.to_account_info(),
                vault: ctx.accounts.wrapper_vault.to_account_info(),
                token_program: ctx.accounts.token_program.to_account_info(),
                system_program: ctx.accounts.system_program.to_account_info(),
            },
            &[seeds],
        ))
    }

    pub fn open_position(ctx: Context<OpenPosition>, side: u8) -> Result<()> {
        require!(side == 1 || side == 2, CreditError::InvalidSide);
        ctx.accounts.position.set_inner(Position {
            owner: ctx.accounts.owner.key(),
            config: ctx.accounts.config.key(),
            listed_market: ctx.accounts.listed_market.key(),
            side,
            bump: ctx.bumps.position,
            trader_bump: ctx.bumps.trader,
            settled: false,
            closed: false,
            defaulted: false,
        });
        // Pays for PolyLend loan creation and the wrapper's frozen balance account.
        fund(
            &ctx.accounts.owner,
            &ctx.accounts.trader,
            &ctx.accounts.system_program,
            15_000_000,
        )
    }

    pub fn deposit_collateral(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        require!(amount > 0, CreditError::ZeroAmount);
        let a = &ctx.accounts;
        require!(
            !a.position.closed && !a.position.settled,
            CreditError::PositionClosed
        );
        let side = a.position.side;
        let destination = if side == 1 {
            &a.escrow_yes
        } else {
            &a.escrow_no
        };
        require_keys_eq!(
            a.user_token.mint,
            destination.mint,
            CreditError::WrongAccount
        );
        token::transfer(
            CpiContext::new(
                a.token_program.key(),
                Transfer {
                    from: a.user_token.to_account_info(),
                    to: destination.to_account_info(),
                    authority: a.owner.to_account_info(),
                },
            ),
            amount,
        )?;
        let key = a.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[a.position.trader_bump]];
        polylend::cpi::deposit_collateral(
            CpiContext::new_with_signer(
                a.lending_program.key(),
                polylend::cpi::accounts::DepositCollateral {
                    owner: a.trader.to_account_info(),
                    pool: a.pool.to_account_info(),
                    listed_market: a.listed_market.to_account_info(),
                    pm_market: a.pm_market.to_account_info(),
                    loan: a.loan.to_account_info(),
                    collateral_vault: a.collateral_vault.to_account_info(),
                    user_token: destination.to_account_info(),
                    token_program: a.token_program.to_account_info(),
                    system_program: a.system_program.to_account_info(),
                },
                &[seeds],
            ),
            side,
            amount,
        )
    }

    pub fn borrow_credit(ctx: Context<CreditFunds>, amount: u64) -> Result<()> {
        require!(amount > 0, CreditError::ZeroAmount);
        let a = &ctx.accounts;
        require!(a.owner.is_signer, CreditError::Unauthorized);
        require!(!a.position.settled, CreditError::PositionClosed);
        let key = a.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[a.position.trader_bump]];
        // PolyLend enforces collateral, LTV, oracle freshness, cutoff and debt ceiling.
        polylend::cpi::borrow(
            CpiContext::new_with_signer(
                a.lending_program.key(),
                polylend::cpi::accounts::Borrow {
                    owner: a.trader.to_account_info(),
                    pool: a.pool.to_account_info(),
                    vault: a.lending_vault.to_account_info(),
                    listed_market: a.listed_market.to_account_info(),
                    pm_market: a.pm_market.to_account_info(),
                    loan: a.loan.to_account_info(),
                    user_usdc: a.escrow_backing.to_account_info(),
                    token_program: a.token_program.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        a.wrap(amount)
    }

    /// 0 = buy YES, 1 = buy NO, 2 = sell YES, 3 = sell NO.
    /// Only the position's listed market is allowed; outputs never reach the wallet.
    pub fn trade(
        mut ctx: Context<Trade>,
        direction: u8,
        amount: u64,
        min_output: u64,
    ) -> Result<()> {
        require!(amount > 0 && min_output > 0, CreditError::ZeroAmount);
        require!(direction < 4, CreditError::InvalidSide);
        let a = &mut ctx.accounts;
        require!(a.funds.owner.is_signer, CreditError::Unauthorized);
        require!(!a.funds.position.settled, CreditError::PositionClosed);
        require!(!a.funds.listed_market.paused, CreditError::MarketPaused);
        let view = PmMarketView::load(&a.funds.pm_market)?;
        require!(
            !view.resolved && Clock::get()?.unix_timestamp < view.end_ts,
            CreditError::MarketClosed
        );
        let buying = direction < 2;
        if buying {
            a.funds.unwrap(amount)?;
        }
        let before = a.funds.escrow_backing.amount;
        let key = a.funds.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[a.funds.position.trader_bump]];
        // Wire format is pinned to the installed pm-AMM SDK IDL. No arbitrary CPI.
        let mut data = vec![248, 198, 158, 145, 225, 117, 135, 200];
        data.push(direction);
        data.extend_from_slice(&amount.to_le_bytes());
        data.extend_from_slice(&min_output.to_le_bytes());
        let mut infos = vec![
            a.funds.trader.to_account_info(),
            a.funds.pm_market.to_account_info(),
            a.backing_mint.to_account_info(),
            a.yes_mint.to_account_info(),
            a.no_mint.to_account_info(),
            a.pm_vault.to_account_info(),
            a.funds.escrow_backing.to_account_info(),
            a.escrow_yes.to_account_info(),
            a.escrow_no.to_account_info(),
            a.dao_backing.to_account_info(),
            a.creator_backing.to_account_info(),
            a.funds.token_program.to_account_info(),
        ];
        let metas = infos
            .iter()
            .enumerate()
            .map(|(i, info)| {
                if i == 2 || i == 11 {
                    AccountMeta::new_readonly(*info.key, false)
                } else {
                    AccountMeta::new(*info.key, i == 0)
                }
            })
            .collect();
        infos.push(a.pm_program.to_account_info());
        invoke_signed(
            &Instruction {
                program_id: PM_AMM_PROGRAM_ID,
                accounts: metas,
                data,
            },
            &infos,
            &[seeds],
        )?;
        a.funds.escrow_backing.reload()?;
        if !buying {
            let proceeds = a
                .funds
                .escrow_backing
                .amount
                .checked_sub(before)
                .ok_or(CreditError::WrongAccount)?;
            a.funds.repay_proceeds(proceeds)?;
        }
        Ok(())
    }

    /// Anyone may settle after resolution; every payout remains in escrow or repays debt.
    pub fn settle(mut ctx: Context<Settlement>) -> Result<()> {
        let a = &mut ctx.accounts;
        require!(!a.funds.position.settled, CreditError::PositionClosed);
        require!(
            PmMarketView::load(&a.funds.pm_market)?.resolved,
            CreditError::MarketClosed
        );
        let credit = a.funds.credit_amount()?;
        if credit > 0 {
            a.funds.unwrap(credit)?;
            a.funds.repay_proceeds(credit)?;
        }
        let key = a.funds.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[a.funds.position.trader_bump]];
        polylend::cpi::settle_resolved_loan(CpiContext::new_with_signer(
            a.funds.lending_program.key(),
            polylend::cpi::accounts::SettleResolvedLoan {
                owner: a.funds.trader.to_account_info(),
                pool: a.funds.pool.to_account_info(),
                vault: a.funds.lending_vault.to_account_info(),
                listed_market: a.funds.listed_market.to_account_info(),
                pm_market: a.funds.pm_market.to_account_info(),
                loan: a.funds.loan.to_account_info(),
                collateral_vault: a.collateral_vault.to_account_info(),
                usdc_mint: a.backing_mint.to_account_info(),
                yes_mint: a.yes_mint.to_account_info(),
                no_mint: a.no_mint.to_account_info(),
                pm_vault: a.pm_vault.to_account_info(),
                user_yes: a.escrow_yes.to_account_info(),
                user_no: a.escrow_no.to_account_info(),
                user_usdc: a.funds.escrow_backing.to_account_info(),
                pm_program: a.pm_program.to_account_info(),
                token_program: a.funds.token_program.to_account_info(),
            },
            &[seeds],
        ))?;
        a.funds.escrow_backing.reload()?;
        let proceeds = a.funds.escrow_backing.amount;
        if proceeds > 0 {
            a.funds.repay_proceeds(proceeds)?;
        }
        a.funds.position.settled = true;
        Ok(())
    }

    /// Borrowers can top up a loss or interest from their wallet, without buying credit.
    pub fn repay_wallet(ctx: Context<WalletRepayment>, amount: u64) -> Result<()> {
        require!(amount > 0, CreditError::ZeroAmount);
        let a = &ctx.accounts;
        require!(a.funds.owner.is_signer, CreditError::Unauthorized);
        polylend::cpi::repay(
            CpiContext::new(
                a.funds.lending_program.key(),
                polylend::cpi::accounts::Repay {
                    payer: a.funds.owner.to_account_info(),
                    pool: a.funds.pool.to_account_info(),
                    vault: a.funds.lending_vault.to_account_info(),
                    listed_market: a.funds.listed_market.to_account_info(),
                    loan: a.funds.loan.to_account_info(),
                    payer_usdc: a.user_backing.to_account_info(),
                    token_program: a.funds.token_program.to_account_info(),
                },
            ),
            amount,
        )
    }

    /// Close a fully repaid position, returning collateral, profit, tokens and escrow rent.
    pub fn withdraw(mut ctx: Context<Withdrawal>) -> Result<()> {
        let a = &mut ctx.accounts;
        require!(a.funds.owner.is_signer, CreditError::Unauthorized);
        let loan = a.funds.load_loan()?;
        require!(
            loan.debt_shares == 0 && !a.funds.position.defaulted,
            CreditError::OutstandingDebt
        );
        let key = a.funds.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[a.funds.position.trader_bump]];
        if loan.collateral > 0 {
            require!(!a.funds.position.settled, CreditError::UnsweptAssets);
            let destination = if a.funds.position.side == 1 {
                &a.escrow_yes
            } else {
                &a.escrow_no
            };
            polylend::cpi::withdraw_collateral(
                CpiContext::new_with_signer(
                    a.funds.lending_program.key(),
                    polylend::cpi::accounts::WithdrawCollateral {
                        owner: a.funds.trader.to_account_info(),
                        pool: a.funds.pool.to_account_info(),
                        listed_market: a.funds.listed_market.to_account_info(),
                        pm_market: a.funds.pm_market.to_account_info(),
                        loan: a.funds.loan.to_account_info(),
                        collateral_vault: a.collateral_vault.to_account_info(),
                        user_token: destination.to_account_info(),
                        token_program: a.funds.token_program.to_account_info(),
                    },
                    &[seeds],
                ),
                loan.collateral,
            )?;
        }
        let credit = a.funds.credit_amount()?;
        if credit > 0 {
            a.funds.unwrap(credit)?;
        }
        a.funds.escrow_backing.reload()?;
        let amount = a.funds.escrow_backing.amount;
        if amount > 0 {
            token::transfer(
                CpiContext::new_with_signer(
                    a.funds.token_program.key(),
                    Transfer {
                        from: a.funds.escrow_backing.to_account_info(),
                        to: a.user_backing.to_account_info(),
                        authority: a.funds.trader.to_account_info(),
                    },
                    &[seeds],
                ),
                amount,
            )?;
        }
        release_tokens(
            &a.escrow_yes,
            &a.user_yes,
            &a.funds.trader,
            &a.funds.owner,
            &a.funds.token_program,
            seeds,
        )?;
        release_tokens(
            &a.escrow_no,
            &a.user_no,
            &a.funds.trader,
            &a.funds.owner,
            &a.funds.token_program,
            seeds,
        )?;
        close_token(
            &a.funds.escrow_backing.to_account_info(),
            &a.funds.trader,
            &a.funds.owner,
            &a.funds.token_program,
            seeds,
        )?;
        if !a.funds.credit_balance.data_is_empty() {
            close_token(
                &a.funds.credit_balance.to_account_info(),
                &a.funds.trader,
                &a.funds.owner,
                &a.funds.token_program,
                seeds,
            )?;
        }
        refund_trader(&a.funds, seeds)?;
        a.funds.position.closed = true;
        Ok(())
    }

    /// Permissionless recovery also handles backing donated after settlement.
    pub fn sweep_recovery(mut ctx: Context<CreditFunds>) -> Result<()> {
        let a = &mut ctx.accounts;
        require!(a.position.settled, CreditError::UnsweptAssets);
        let credit = a.credit_amount()?;
        if credit > 0 {
            a.unwrap(credit)?;
        }
        a.escrow_backing.reload()?;
        let amount = a.escrow_backing.amount;
        a.repay_proceeds(amount)
    }

    /// Only admin can realize an actual loss, after resolution and complete recovery.
    /// The owner need not cooperate. A defaulted position can never withdraw/reborrow.
    pub fn finalize_loss(mut ctx: Context<FinalizeLoss>) -> Result<()> {
        let a = &mut ctx.accounts;
        require!(a.funds.position.settled, CreditError::UnsweptAssets);
        require!(
            a.funds.load_loan()?.collateral == 0 && a.funds.credit_amount()? == 0,
            CreditError::UnsweptAssets
        );
        require!(
            a.funds.escrow_backing.amount == 0
                && token_balance(&a.escrow_yes)? == 0
                && token_balance(&a.escrow_no)? == 0,
            CreditError::UnsweptAssets
        );
        let key = a.funds.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[a.funds.position.trader_bump]];
        let mut consent = a.funds.trader.to_account_info();
        consent.is_signer = true;
        polylend::cpi::write_off_bad_debt(
            CpiContext::new_with_signer(
                a.funds.lending_program.key(),
                polylend::cpi::accounts::WriteOff {
                    admin: a.admin.to_account_info(),
                    pool: a.funds.pool.to_account_info(),
                    listed_market: a.funds.listed_market.to_account_info(),
                    pm_market: a.funds.pm_market.to_account_info(),
                    loan: a.funds.loan.to_account_info(),
                },
                &[seeds],
            )
            .with_remaining_accounts(vec![consent]),
        )?;
        a.funds.position.defaulted = true;
        a.funds.position.closed = true;
        Ok(())
    }

    /// Return unused restricted credit to the lending pool, debt first.
    pub fn repay_credit(ctx: Context<CreditFunds>, amount: u64) -> Result<()> {
        require!(amount > 0, CreditError::ZeroAmount);
        require!(ctx.accounts.owner.is_signer, CreditError::Unauthorized);
        ctx.accounts.unwrap(amount)?;
        ctx.accounts.repay_proceeds(amount)
    }
}

fn fund<'info>(
    payer: &Signer<'info>,
    destination: &UncheckedAccount<'info>,
    system: &Program<'info, System>,
    amount: u64,
) -> Result<()> {
    anchor_lang::system_program::transfer(
        CpiContext::new(
            system.key(),
            anchor_lang::system_program::Transfer {
                from: payer.to_account_info(),
                to: destination.to_account_info(),
            },
        ),
        amount,
    )
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub pool: Pubkey,
    pub backing_mint: Pubkey,
    pub bump: u8,
    pub authority_bump: u8,
}
#[account]
#[derive(InitSpace)]
pub struct Position {
    pub owner: Pubkey,
    pub config: Pubkey,
    pub listed_market: Pubkey,
    pub side: u8,
    pub bump: u8,
    pub trader_bump: u8,
    pub settled: bool,
    pub closed: bool,
    pub defaulted: bool,
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut, address = pool.admin)]
    pub admin: Signer<'info>,
    pub pool: Box<Account<'info, Pool>>,
    #[account(address = pool.usdc_mint)]
    pub backing_mint: Box<Account<'info, Mint>>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config", pool.key().as_ref()], bump)]
    pub config: Box<Account<'info, Config>>,
    /// CHECK: system-owned rent-paying signing PDA, never exposed to the borrower.
    #[account(mut, seeds = [b"authority", config.key().as_ref()], bump)]
    pub authority: UncheckedAccount<'info>,
    /// CHECK: wrapper CPI validates all wrapper PDAs and initializes them atomically.
    #[account(mut)]
    pub wrapper_config: UncheckedAccount<'info>,
    /// CHECK: validated by wrapper CPI.
    #[account(mut)]
    pub wrapped_mint: UncheckedAccount<'info>,
    /// CHECK: validated by wrapper CPI.
    #[account(mut)]
    pub wrapper_vault: UncheckedAccount<'info>,
    pub wrapper_program: Program<'info, RestrictedUsdc>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(side: u8)]
pub struct OpenPosition<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,
    #[account(seeds = [b"config", config.pool.as_ref()], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,
    #[account(constraint = listed_market.pool == config.pool)]
    pub listed_market: Box<Account<'info, ListedMarket>>,
    #[account(init, payer = owner, space = 8 + Position::INIT_SPACE, seeds = [b"position", config.key().as_ref(), owner.key().as_ref(), listed_market.key().as_ref(), &[side]], bump)]
    pub position: Box<Account<'info, Position>>,
    /// CHECK: system-owned PDA; its only signer is this program.
    #[account(mut, seeds = [b"trader", position.key().as_ref()], bump)]
    pub trader: UncheckedAccount<'info>,
    #[account(address = config.backing_mint)]
    pub backing_mint: Box<Account<'info, Mint>>,
    #[account(address = listed_market.yes_mint)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(address = listed_market.no_mint)]
    pub no_mint: Box<Account<'info, Mint>>,
    #[account(init, payer = owner, seeds = [b"backing", position.key().as_ref()], bump, token::mint = backing_mint, token::authority = trader)]
    pub escrow_backing: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = owner, seeds = [b"yes", position.key().as_ref()], bump, token::mint = yes_mint, token::authority = trader)]
    pub escrow_yes: Box<Account<'info, TokenAccount>>,
    #[account(init, payer = owner, seeds = [b"no", position.key().as_ref()], bump, token::mint = no_mint, token::authority = trader)]
    pub escrow_no: Box<Account<'info, TokenAccount>>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub owner: Signer<'info>,
    #[account(has_one = owner, has_one = listed_market, seeds = [b"position", position.config.as_ref(), owner.key().as_ref(), listed_market.key().as_ref(), &[position.side]], bump = position.bump)]
    pub position: Box<Account<'info, Position>>,
    /// CHECK: PDA signer, funded at position creation.
    #[account(mut, seeds = [b"trader", position.key().as_ref()], bump = position.trader_bump)]
    pub trader: UncheckedAccount<'info>,
    pub pool: Box<Account<'info, Pool>>,
    #[account(has_one = pool, has_one = pm_market)]
    pub listed_market: Box<Account<'info, ListedMarket>>,
    /// CHECK: pinned by ListedMarket; PolyLend validates owner/discriminator.
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: canonical loan, initialized and validated by PolyLend CPI.
    #[account(mut, seeds = [b"loan", listed_market.key().as_ref(), trader.key().as_ref(), &[position.side]], bump, seeds::program = polylend::ID)]
    pub loan: UncheckedAccount<'info>,
    #[account(mut)]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::authority = owner)]
    pub user_token: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"yes", position.key().as_ref()], bump, token::authority = trader)]
    pub escrow_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"no", position.key().as_ref()], bump, token::authority = trader)]
    pub escrow_no: Box<Account<'info, TokenAccount>>,
    pub lending_program: Program<'info, polylend::program::Polylend>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CreditFunds<'info> {
    /// CHECK: position pins its owner. Spending/withdrawal handlers require its signature;
    /// settlement is permissionless and loss finalization requires the pool admin.
    #[account(mut)]
    pub owner: UncheckedAccount<'info>,
    #[account(seeds = [b"config", config.pool.as_ref()], bump = config.bump, has_one = pool)]
    pub config: Box<Account<'info, Config>>,
    #[account(mut, constraint = !position.closed @ CreditError::PositionClosed, has_one = owner, has_one = config, has_one = listed_market, seeds = [b"position", config.key().as_ref(), owner.key().as_ref(), listed_market.key().as_ref(), &[position.side]], bump = position.bump)]
    pub position: Box<Account<'info, Position>>,
    /// CHECK: PDA signer used only in constrained CPIs.
    #[account(mut, seeds = [b"trader", position.key().as_ref()], bump = position.trader_bump)]
    pub trader: UncheckedAccount<'info>,
    /// CHECK: wrapper approver, a program-only signer.
    #[account(seeds = [b"authority", config.key().as_ref()], bump = config.authority_bump)]
    pub authority: UncheckedAccount<'info>,
    #[account(mut, constraint = pool.usdc_mint == config.backing_mint, constraint = pool.vault == lending_vault.key())]
    pub pool: Box<Account<'info, Pool>>,
    #[account(mut)]
    pub lending_vault: Box<Account<'info, TokenAccount>>,
    #[account(mut, has_one = pool, has_one = pm_market)]
    pub listed_market: Box<Account<'info, ListedMarket>>,
    /// CHECK: pinned by listed market; validated in lending/trading handlers.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: canonical PolyLend loan, validated by CPI (and deserialized for repayment).
    #[account(mut, seeds = [b"loan", listed_market.key().as_ref(), trader.key().as_ref(), &[position.side]], bump, seeds::program = polylend::ID)]
    pub loan: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"backing", position.key().as_ref()], bump, token::mint = config.backing_mint, token::authority = trader)]
    pub escrow_backing: Box<Account<'info, TokenAccount>>,
    #[account(seeds = [b"config", config.backing_mint.as_ref()], bump = wrapper_config.bump, seeds::program = restricted_usdc::ID, constraint = wrapper_config.authority == authority.key())]
    pub wrapper_config: Box<Account<'info, restricted_usdc::Config>>,
    /// CHECK: canonical wrapper mint; validated again by wrapper CPI.
    #[account(mut, seeds = [b"mint", wrapper_config.key().as_ref()], bump, seeds::program = restricted_usdc::ID)]
    pub wrapped_mint: UncheckedAccount<'info>,
    /// CHECK: canonical wrapper reserve; validated again by wrapper CPI.
    #[account(mut, seeds = [b"vault", wrapper_config.key().as_ref()], bump, seeds::program = restricted_usdc::ID)]
    pub wrapper_vault: UncheckedAccount<'info>,
    /// CHECK: canonical frozen credit balance; wrapper may initialize it during borrowing.
    #[account(mut, seeds = [b"balance", wrapper_config.key().as_ref(), trader.key().as_ref()], bump, seeds::program = restricted_usdc::ID)]
    pub credit_balance: UncheckedAccount<'info>,
    pub lending_program: Program<'info, polylend::program::Polylend>,
    pub wrapper_program: Program<'info, RestrictedUsdc>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

impl<'info> CreditFunds<'info> {
    fn load_loan(&self) -> Result<polylend::state::Loan> {
        require_keys_eq!(*self.loan.owner, polylend::ID, CreditError::WrongAccount);
        polylend::state::Loan::try_deserialize(&mut &self.loan.try_borrow_data()?[..])
    }
    fn credit_amount(&self) -> Result<u64> {
        token_balance(&self.credit_balance)
    }
    fn wrapper_accounts(&self) -> restricted_usdc::cpi::accounts::MoveFunds<'info> {
        restricted_usdc::cpi::accounts::MoveFunds {
            user: self.trader.to_account_info(),
            config: self.wrapper_config.to_account_info(),
            wrapped_mint: self.wrapped_mint.to_account_info(),
            vault: self.wrapper_vault.to_account_info(),
            user_backing: self.escrow_backing.to_account_info(),
            user_wrapped: self.credit_balance.to_account_info(),
            token_program: self.token_program.to_account_info(),
            system_program: self.system_program.to_account_info(),
        }
    }
    fn wrap(&self, amount: u64) -> Result<()> {
        if amount == 0 {
            return Ok(());
        }
        let key = self.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[self.position.trader_bump]];
        restricted_usdc::cpi::deposit(
            CpiContext::new_with_signer(
                self.wrapper_program.key(),
                self.wrapper_accounts(),
                &[seeds],
            ),
            amount,
        )
    }
    fn unwrap(&self, amount: u64) -> Result<()> {
        let key = self.position.key();
        let config_key = self.config.key();
        let trader: &[&[u8]] = &[b"trader", key.as_ref(), &[self.position.trader_bump]];
        let approver: &[&[u8]] = &[
            b"authority",
            config_key.as_ref(),
            &[self.config.authority_bump],
        ];
        restricted_usdc::cpi::redeem(
            CpiContext::new_with_signer(
                self.wrapper_program.key(),
                restricted_usdc::cpi::accounts::Redeem {
                    funds: self.wrapper_accounts(),
                    authority: self.authority.to_account_info(),
                },
                &[trader, approver],
            ),
            amount,
        )
    }
    fn repay_proceeds(&mut self, amount: u64) -> Result<()> {
        if amount == 0 {
            return Ok(());
        }
        let loan = self.load_loan()?;
        if loan.debt_shares == 0 {
            return self.wrap(amount);
        }
        let key = self.position.key();
        let seeds: &[&[u8]] = &[b"trader", key.as_ref(), &[self.position.trader_bump]];
        self.escrow_backing.reload()?;
        let before = self.escrow_backing.amount;
        polylend::cpi::repay(
            CpiContext::new_with_signer(
                self.lending_program.key(),
                polylend::cpi::accounts::Repay {
                    payer: self.trader.to_account_info(),
                    pool: self.pool.to_account_info(),
                    vault: self.lending_vault.to_account_info(),
                    listed_market: self.listed_market.to_account_info(),
                    loan: self.loan.to_account_info(),
                    payer_usdc: self.escrow_backing.to_account_info(),
                    token_program: self.token_program.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        self.escrow_backing.reload()?;
        let paid = before
            .checked_sub(self.escrow_backing.amount)
            .ok_or(CreditError::WrongAccount)?;
        self.wrap(amount.checked_sub(paid).ok_or(CreditError::WrongAccount)?)
    }
}

#[derive(Accounts)]
pub struct Trade<'info> {
    pub funds: CreditFunds<'info>,
    #[account(address = funds.config.backing_mint)]
    pub backing_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = funds.listed_market.yes_mint)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = funds.listed_market.no_mint)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: pm-AMM validates this market's backing vault.
    #[account(mut)]
    pub pm_vault: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"yes", funds.position.key().as_ref()], bump, token::mint = yes_mint, token::authority = funds.trader)]
    pub escrow_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"no", funds.position.key().as_ref()], bump, token::mint = no_mint, token::authority = funds.trader)]
    pub escrow_no: Box<Account<'info, TokenAccount>>,
    /// CHECK: pm-AMM validates DAO recipient.
    #[account(mut)]
    pub dao_backing: UncheckedAccount<'info>,
    /// CHECK: pm-AMM validates creator recipient. Never arbitrary trade data.
    #[account(mut)]
    pub creator_backing: UncheckedAccount<'info>,
    /// CHECK: executable and fixed external program, not caller-selected.
    #[account(address = PM_AMM_PROGRAM_ID, executable)]
    pub pm_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct Settlement<'info> {
    pub funds: CreditFunds<'info>,
    #[account(mut, constraint = collateral_vault.key() == funds.listed_market.vault_for_side(funds.position.side)?)]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    #[account(address = funds.config.backing_mint)]
    pub backing_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = funds.listed_market.yes_mint)]
    pub yes_mint: Box<Account<'info, Mint>>,
    #[account(mut, address = funds.listed_market.no_mint)]
    pub no_mint: Box<Account<'info, Mint>>,
    /// CHECK: validated by pm-AMM.
    #[account(mut)]
    pub pm_vault: UncheckedAccount<'info>,
    #[account(mut, seeds = [b"yes", funds.position.key().as_ref()], bump, token::mint = yes_mint, token::authority = funds.trader)]
    pub escrow_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, seeds = [b"no", funds.position.key().as_ref()], bump, token::mint = no_mint, token::authority = funds.trader)]
    pub escrow_no: Box<Account<'info, TokenAccount>>,
    /// CHECK: fixed external program.
    #[account(address = PM_AMM_PROGRAM_ID, executable)]
    pub pm_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct WalletRepayment<'info> {
    pub funds: CreditFunds<'info>,
    #[account(mut, token::mint = funds.config.backing_mint, token::authority = funds.owner)]
    pub user_backing: Box<Account<'info, TokenAccount>>,
}

#[derive(Accounts)]
pub struct Withdrawal<'info> {
    pub funds: CreditFunds<'info>,
    #[account(mut, constraint = collateral_vault.key() == funds.listed_market.vault_for_side(funds.position.side)?)]
    pub collateral_vault: Box<Account<'info, TokenAccount>>,
    /// CHECK: canonical escrow, may have been closed by settlement. Validated by helper before transfer.
    #[account(mut, seeds = [b"yes", funds.position.key().as_ref()], bump)]
    pub escrow_yes: UncheckedAccount<'info>,
    /// CHECK: canonical escrow, may have been closed by settlement.
    #[account(mut, seeds = [b"no", funds.position.key().as_ref()], bump)]
    pub escrow_no: UncheckedAccount<'info>,
    #[account(mut, token::mint = funds.config.backing_mint, token::authority = funds.owner)]
    pub user_backing: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = funds.listed_market.yes_mint, token::authority = funds.owner)]
    pub user_yes: Box<Account<'info, TokenAccount>>,
    #[account(mut, token::mint = funds.listed_market.no_mint, token::authority = funds.owner)]
    pub user_no: Box<Account<'info, TokenAccount>>,
}

#[derive(Accounts)]
pub struct FinalizeLoss<'info> {
    pub funds: CreditFunds<'info>,
    #[account(address = funds.pool.admin)]
    pub admin: Signer<'info>,
    /// CHECK: canonical escrow, may have been closed by settlement.
    #[account(seeds = [b"yes", funds.position.key().as_ref()], bump)]
    pub escrow_yes: UncheckedAccount<'info>,
    /// CHECK: canonical escrow, may have been closed by settlement.
    #[account(seeds = [b"no", funds.position.key().as_ref()], bump)]
    pub escrow_no: UncheckedAccount<'info>,
}

fn token_balance(account: &UncheckedAccount) -> Result<u64> {
    if account.data_is_empty() {
        return Ok(0);
    }
    require_keys_eq!(*account.owner, token::ID, CreditError::WrongAccount);
    Ok(TokenAccount::try_deserialize(&mut &account.try_borrow_data()?[..])?.amount)
}
fn close_token<'info>(
    account: &AccountInfo<'info>,
    trader: &UncheckedAccount<'info>,
    owner: &UncheckedAccount<'info>,
    program: &Program<'info, Token>,
    seeds: &[&[u8]],
) -> Result<()> {
    token::close_account(CpiContext::new_with_signer(
        program.key(),
        token::CloseAccount {
            account: account.clone(),
            destination: owner.to_account_info(),
            authority: trader.to_account_info(),
        },
        &[seeds],
    ))
}
fn release_tokens<'info>(
    escrow: &UncheckedAccount<'info>,
    recipient: &Account<'info, TokenAccount>,
    trader: &UncheckedAccount<'info>,
    owner: &UncheckedAccount<'info>,
    program: &Program<'info, Token>,
    seeds: &[&[u8]],
) -> Result<()> {
    if escrow.data_is_empty() {
        return Ok(());
    }
    require_keys_eq!(*escrow.owner, token::ID, CreditError::WrongAccount);
    let account = TokenAccount::try_deserialize(&mut &escrow.try_borrow_data()?[..])?;
    require_keys_eq!(account.owner, trader.key(), CreditError::WrongAccount);
    require_keys_eq!(account.mint, recipient.mint, CreditError::WrongAccount);
    if account.amount > 0 {
        token::transfer(
            CpiContext::new_with_signer(
                program.key(),
                Transfer {
                    from: escrow.to_account_info(),
                    to: recipient.to_account_info(),
                    authority: trader.to_account_info(),
                },
                &[seeds],
            ),
            account.amount,
        )?;
    }
    close_token(&escrow.to_account_info(), trader, owner, program, seeds)
}
fn refund_trader<'info>(a: &CreditFunds<'info>, seeds: &[&[u8]]) -> Result<()> {
    anchor_lang::system_program::transfer(
        CpiContext::new_with_signer(
            a.system_program.key(),
            anchor_lang::system_program::Transfer {
                from: a.trader.to_account_info(),
                to: a.owner.to_account_info(),
            },
            &[seeds],
        ),
        a.trader.lamports(),
    )
}

#[error_code]
pub enum CreditError {
    #[msg("Amount and minimum output must be positive")]
    ZeroAmount,
    #[msg("Invalid side or direction")]
    InvalidSide,
    #[msg("Unexpected account")]
    WrongAccount,
    #[msg("Market is paused")]
    MarketPaused,
    #[msg("Market is resolved or expired")]
    MarketClosed,
    #[msg("Owner signature required")]
    Unauthorized,
    #[msg("Position is settled or closed")]
    PositionClosed,
    #[msg("Repay debt before withdrawing")]
    OutstandingDebt,
    #[msg("Settle and sweep all assets before recording a loss")]
    UnsweptAssets,
}
