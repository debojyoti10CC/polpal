use anchor_lang::prelude::*;
use anchor_spl::token::{
    self, Burn, FreezeAccount, Mint, MintTo, ThawAccount, Token, TokenAccount, Transfer,
};

declare_id!("EnF4LMkStK1uZ4FqLzDKKFY1TmCbRBb6cR9c3SVFHhBB");

#[program]
pub mod restricted_usdc {
    use super::*;

    pub fn initialize(ctx: Context<Initialize>) -> Result<()> {
        ctx.accounts.config.set_inner(Config {
            authority: ctx.accounts.authority.key(),
            backing_mint: ctx.accounts.backing_mint.key(),
            bump: ctx.bumps.config,
        });
        Ok(())
    }

    pub fn deposit(ctx: Context<MoveFunds>, amount: u64) -> Result<()> {
        require!(amount > 0, WrapperError::ZeroAmount);
        token::transfer(
            CpiContext::new(
                ctx.accounts.token_program.key(),
                Transfer {
                    from: ctx.accounts.user_backing.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.user.to_account_info(),
                },
            ),
            amount,
        )?;
        let backing = ctx.accounts.config.backing_mint;
        let seeds: &[&[u8]] = &[b"config", backing.as_ref(), &[ctx.accounts.config.bump]];
        if ctx.accounts.user_wrapped.is_frozen() {
            token::thaw_account(CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                ThawAccount {
                    account: ctx.accounts.user_wrapped.to_account_info(),
                    mint: ctx.accounts.wrapped_mint.to_account_info(),
                    authority: ctx.accounts.config.to_account_info(),
                },
                &[seeds],
            ))?;
        }
        token::mint_to(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                MintTo {
                    mint: ctx.accounts.wrapped_mint.to_account_info(),
                    to: ctx.accounts.user_wrapped.to_account_info(),
                    authority: ctx.accounts.config.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        token::freeze_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            FreezeAccount {
                account: ctx.accounts.user_wrapped.to_account_info(),
                mint: ctx.accounts.wrapped_mint.to_account_info(),
                authority: ctx.accounts.config.to_account_info(),
            },
            &[seeds],
        ))?;
        Ok(())
    }

    // Protocol approval is mandatory: borrowers cannot independently cash out credit.
    pub fn redeem(ctx: Context<Redeem>, amount: u64) -> Result<()> {
        require!(amount > 0, WrapperError::ZeroAmount);
        let a = &ctx.accounts.funds;
        let backing = a.config.backing_mint;
        let seeds: &[&[u8]] = &[b"config", backing.as_ref(), &[a.config.bump]];
        token::thaw_account(CpiContext::new_with_signer(
            a.token_program.key(),
            ThawAccount {
                account: a.user_wrapped.to_account_info(),
                mint: a.wrapped_mint.to_account_info(),
                authority: a.config.to_account_info(),
            },
            &[seeds],
        ))?;
        token::burn(
            CpiContext::new(
                a.token_program.key(),
                Burn {
                    mint: a.wrapped_mint.to_account_info(),
                    from: a.user_wrapped.to_account_info(),
                    authority: a.user.to_account_info(),
                },
            ),
            amount,
        )?;
        token::freeze_account(CpiContext::new_with_signer(
            a.token_program.key(),
            FreezeAccount {
                account: a.user_wrapped.to_account_info(),
                mint: a.wrapped_mint.to_account_info(),
                authority: a.config.to_account_info(),
            },
            &[seeds],
        ))?;
        token::transfer(
            CpiContext::new_with_signer(
                a.token_program.key(),
                Transfer {
                    from: a.vault.to_account_info(),
                    to: a.user_backing.to_account_info(),
                    authority: a.config.to_account_info(),
                },
                &[seeds],
            ),
            amount,
        )?;
        Ok(())
    }
}

#[account]
pub struct Config {
    pub authority: Pubkey,
    pub backing_mint: Pubkey,
    pub bump: u8,
}

#[derive(Accounts)]
pub struct Initialize<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    pub backing_mint: Account<'info, Mint>,
    #[account(init, payer = authority, space = 8 + 32 + 32 + 1, seeds = [b"config", backing_mint.key().as_ref()], bump)]
    pub config: Account<'info, Config>,
    #[account(init, payer = authority, seeds = [b"mint", config.key().as_ref()], bump, mint::decimals = backing_mint.decimals, mint::authority = config, mint::freeze_authority = config)]
    pub wrapped_mint: Account<'info, Mint>,
    #[account(init, payer = authority, seeds = [b"vault", config.key().as_ref()], bump, token::mint = backing_mint, token::authority = config)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct MoveFunds<'info> {
    #[account(mut)]
    pub user: Signer<'info>,
    #[account(seeds = [b"config", config.backing_mint.as_ref()], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, seeds = [b"mint", config.key().as_ref()], bump)]
    pub wrapped_mint: Account<'info, Mint>,
    #[account(mut, seeds = [b"vault", config.key().as_ref()], bump, token::mint = config.backing_mint, token::authority = config)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = config.backing_mint, token::authority = user)]
    pub user_backing: Account<'info, TokenAccount>,
    #[account(init_if_needed, payer = user, seeds = [b"balance", config.key().as_ref(), user.key().as_ref()], bump, token::mint = wrapped_mint, token::authority = user)]
    pub user_wrapped: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct Redeem<'info> {
    pub funds: MoveFunds<'info>,
    #[account(address = funds.config.authority)]
    pub authority: Signer<'info>,
}

#[error_code]
pub enum WrapperError {
    #[msg("Amount must be positive")]
    ZeroAmount,
}
