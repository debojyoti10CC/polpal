//! Read-only view of a pm-AMM `Market` account.
//!
//! pm-AMM (https://github.com/sparkfun-labs/pm-amm) stores `Market` as a Borsh
//! Anchor account. We read the few fields we need by byte offset instead of
//! depending on the pm-AMM crate. Offsets were checked against the pm-AMM
//! `idl/pm_amm.json` field order:
//!
//! | offset | field            | type   |
//! |--------|------------------|--------|
//! | 0      | discriminator    | [u8;8] |
//! | 8      | authority        | Pubkey |
//! | 40     | market_id        | u64    |
//! | 48     | collateral_mint  | Pubkey |
//! | 80     | yes_mint         | Pubkey |
//! | 112    | no_mint          | Pubkey |
//! | 144    | vault            | Pubkey |
//! | 176    | start_ts         | i64    |
//! | 184    | end_ts           | i64    |
//! | 192    | l_zero           | u128   |
//! | 208    | reserve_yes      | u128   |
//! | 224    | reserve_no       | u128   |
//! | 240    | last_accrual_ts  | i64    |
//! | 248    | cum_yes_per_share| u128   |
//! | 264    | cum_no_per_share | u128   |
//! | 280    | total_yes_distr. | u64    |
//! | 288    | total_no_distr.  | u64    |
//! | 296    | total_lp_shares  | u128   |
//! | 312    | resolved         | bool   |
//! | 313    | winning_side     | u8     |

use anchor_lang::prelude::*;

use crate::errors::LendError;

/// pm-AMM program id (same on devnet and mainnet).
pub const PM_AMM_PROGRAM_ID: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");

/// Anchor discriminator of the pm-AMM `Market` account (from the pm-AMM IDL).
pub const MARKET_DISCRIMINATOR: [u8; 8] = [219, 190, 213, 55, 0, 227, 198, 154];

pub const SIDE_YES: u8 = 1;
pub const SIDE_NO: u8 = 2;

const MIN_LEN: usize = 314;

pub struct PmMarketView {
    pub collateral_mint: Pubkey,
    pub yes_mint: Pubkey,
    pub no_mint: Pubkey,
    pub end_ts: i64,
    pub resolved: bool,
    /// 0 = unresolved, 1 = YES, 2 = NO
    pub winning_side: u8,
}

impl PmMarketView {
    pub fn load(info: &AccountInfo) -> Result<Self> {
        require_keys_eq!(*info.owner, PM_AMM_PROGRAM_ID, LendError::NotPmAmmMarket);
        let data = info.try_borrow_data()?;
        require!(data.len() >= MIN_LEN, LendError::NotPmAmmMarket);
        require!(data[0..8] == MARKET_DISCRIMINATOR, LendError::NotPmAmmMarket);

        Ok(Self {
            collateral_mint: read_pubkey(&data, 48),
            yes_mint: read_pubkey(&data, 80),
            no_mint: read_pubkey(&data, 112),
            end_ts: i64::from_le_bytes(data[184..192].try_into().unwrap()),
            resolved: data[312] != 0,
            winning_side: data[313],
        })
    }

    pub fn mint_for_side(&self, side: u8) -> Result<Pubkey> {
        match side {
            SIDE_YES => Ok(self.yes_mint),
            SIDE_NO => Ok(self.no_mint),
            _ => err!(LendError::InvalidSide),
        }
    }
}

fn read_pubkey(data: &[u8], offset: usize) -> Pubkey {
    let bytes: [u8; 32] = data[offset..offset + 32].try_into().unwrap();
    Pubkey::new_from_array(bytes)
}
