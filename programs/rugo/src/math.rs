use anchor_lang::prelude::*;

use crate::errors::LendError;

pub const BPS: u128 = 10_000;
pub const WAD: u128 = 1_000_000_000_000_000_000;
/// 1 USDC / 1 outcome token, 6 decimals.
pub const PRICE_ONE: u64 = 1_000_000;
pub const SECONDS_PER_YEAR: u128 = 31_536_000;

/// Virtual shares/assets protect the first lender from share-inflation attacks.
pub const VIRTUAL_SHARES: u128 = 1_000_000;
pub const VIRTUAL_ASSETS: u128 = 1;

pub fn mul_div_floor(a: u128, b: u128, c: u128) -> Result<u128> {
    require!(c != 0, LendError::MathOverflow);
    a.checked_mul(b)
        .map(|x| x / c)
        .ok_or_else(|| error!(LendError::MathOverflow))
}

pub fn mul_div_ceil(a: u128, b: u128, c: u128) -> Result<u128> {
    require!(c != 0, LendError::MathOverflow);
    let p = a.checked_mul(b).ok_or(LendError::MathOverflow)?;
    Ok(p.div_ceil(c))
}

pub fn to_u64(x: u128) -> Result<u64> {
    u64::try_from(x).map_err(|_| error!(LendError::MathOverflow))
}

/// Debt owed for `shares` at `index`, rounded up (in favour of the pool).
pub fn debt_from_shares(shares: u128, index: u128) -> Result<u64> {
    to_u64(mul_div_ceil(shares, index, WAD)?)
}

/// Shares minted for borrowing `amount`, rounded up (in favour of the pool).
pub fn shares_for_borrow(amount: u64, index: u128) -> Result<u128> {
    mul_div_ceil(amount as u128, WAD, index)
}

/// Shares burned for repaying `amount`, rounded down (in favour of the pool).
pub fn shares_for_repay(amount: u64, index: u128) -> Result<u128> {
    mul_div_floor(amount as u128, WAD, index)
}

/// USDC value of `amount` outcome tokens at `price` (both 6 decimals).
pub fn collateral_value(amount: u64, price: u64) -> Result<u128> {
    mul_div_floor(amount as u128, price as u128, PRICE_ONE as u128)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn shares_round_trip_favours_pool() {
        let index = WAD + WAD / 3; // 1.333…
        let s = shares_for_borrow(1_000_000, index).unwrap();
        let d = debt_from_shares(s, index).unwrap();
        assert!(d >= 1_000_000);
        let burned = shares_for_repay(d, index).unwrap();
        assert!(burned <= s);
    }

    #[test]
    fn value() {
        assert_eq!(collateral_value(2_000_000, 700_000).unwrap(), 1_400_000);
    }
}
