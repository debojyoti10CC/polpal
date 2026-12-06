use anchor_lang::prelude::*;

#[error_code]
pub enum LendError {
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Amount must be greater than zero")]
    ZeroAmount,
    #[msg("Account is not a pm-AMM market")]
    NotPmAmmMarket,
    #[msg("pm-AMM market collateral mint does not match the pool mint")]
    CollateralMintMismatch,
    #[msg("Token mint does not match the market's YES/NO mint")]
    WrongOutcomeMint,
    #[msg("Invalid side: use 1 for YES or 2 for NO")]
    InvalidSide,
    #[msg("Invalid risk parameters")]
    InvalidParams,
    #[msg("Market is paused")]
    MarketPaused,
    #[msg("Market already resolved")]
    MarketResolved,
    #[msg("Borrowing is closed for this market (past the borrow cutoff)")]
    BorrowCutoff,
    #[msg("Price is stale; wait for the keeper to push a fresh price")]
    StalePrice,
    #[msg("Price must be between 0 and 1,000,000")]
    InvalidPrice,
    #[msg("Borrow exceeds the allowed loan-to-value")]
    ExceedsLtv,
    #[msg("Borrow exceeds the market debt ceiling")]
    DebtCeiling,
    #[msg("Not enough liquidity in the pool")]
    InsufficientLiquidity,
    #[msg("Not enough collateral")]
    InsufficientCollateral,
    #[msg("Not enough lender shares")]
    InsufficientShares,
    #[msg("Loan is healthy and cannot be liquidated")]
    LoanHealthy,
    #[msg("Loan has no debt")]
    NoDebt,
    #[msg("Loan still has collateral value; liquidate instead of writing off")]
    NotBadDebt,
    #[msg("Unauthorized")]
    Unauthorized,
    #[msg("Liquidation would seize less than the minimum requested")]
    SlippageExceeded,
    #[msg("pm-AMM price and CoinGecko fair price diverge too much; borrowing is paused")]
    PriceDivergence,
}
