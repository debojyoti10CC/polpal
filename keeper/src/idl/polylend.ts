/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/polylend.json`.
 */
export type Polylend = {
  "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj",
  "metadata": {
    "name": "polylend",
    "version": "0.1.0",
    "spec": "0.1.0",
    "description": "Lending against pm-AMM prediction-market positions on Solana"
  },
  "instructions": [
    {
      "name": "accrue",
      "docs": [
        "Permissionless interest accrual (useful for UIs and keepers)."
      ],
      "discriminator": [
        23,
        76,
        128,
        149,
        229,
        247,
        72,
        228
      ],
      "accounts": [
        {
          "name": "pool",
          "writable": true
        }
      ],
      "args": []
    },
    {
      "name": "borrow",
      "discriminator": [
        228,
        253,
        131,
        202,
        207,
        116,
        89,
        18
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pmMarket",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "deposit",
      "discriminator": [
        242,
        35,
        198,
        137,
        82,
        225,
        242,
        182
      ],
      "accounts": [
        {
          "name": "lender",
          "writable": true,
          "signer": true
        },
        {
          "name": "pool",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "lenderPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  101,
                  110,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "lender"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "depositCollateral",
      "discriminator": [
        156,
        131,
        142,
        116,
        146,
        247,
        162,
        120
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "pool",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "listedMarket"
        },
        {
          "name": "pmMarket",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "userToken",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "side",
          "type": "u8"
        },
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "initPool",
      "discriminator": [
        116,
        233,
        199,
        204,
        115,
        159,
        171,
        36
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "usdcMint"
        },
        {
          "name": "pool",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  112,
                  111,
                  111,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "usdcMint"
              }
            ]
          }
        },
        {
          "name": "vault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  118,
                  97,
                  117,
                  108,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "oracle",
          "type": "pubkey"
        },
        {
          "name": "rates",
          "type": {
            "defined": {
              "name": "rateModel"
            }
          }
        }
      ]
    },
    {
      "name": "liquidate",
      "docs": [
        "Repay part of an unhealthy (or expiring) loan and seize collateral at a",
        "discount. The liquidator usually sells the seized tokens on pm-AMM in",
        "the same transaction."
      ],
      "discriminator": [
        223,
        179,
        226,
        125,
        48,
        46,
        39,
        74
      ],
      "accounts": [
        {
          "name": "liquidator",
          "signer": true
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pmMarket",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "liquidatorUsdc",
          "writable": true
        },
        {
          "name": "liquidatorToken",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "repayAmount",
          "type": "u64"
        },
        {
          "name": "minSeize",
          "type": "u64"
        }
      ]
    },
    {
      "name": "listMarket",
      "discriminator": [
        161,
        93,
        3,
        53,
        190,
        113,
        67,
        32
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool"
        },
        {
          "name": "pmMarket"
        },
        {
          "name": "yesMint"
        },
        {
          "name": "noMint"
        },
        {
          "name": "listedMarket",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  97,
                  114,
                  107,
                  101,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "pmMarket"
              }
            ]
          }
        },
        {
          "name": "yesVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  108,
                  108,
                  97,
                  116,
                  101,
                  114,
                  97,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "listedMarket"
              },
              {
                "kind": "account",
                "path": "yesMint"
              }
            ]
          }
        },
        {
          "name": "noVault",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  108,
                  108,
                  97,
                  116,
                  101,
                  114,
                  97,
                  108
                ]
              },
              {
                "kind": "account",
                "path": "listedMarket"
              },
              {
                "kind": "account",
                "path": "noMint"
              }
            ]
          }
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "riskParams"
            }
          }
        }
      ]
    },
    {
      "name": "pushPrice",
      "docs": [
        "Oracle pushes the current pm-AMM YES price and the CoinGecko-derived",
        "fair YES price (both 6 decimals)."
      ],
      "discriminator": [
        113,
        238,
        232,
        235,
        60,
        71,
        127,
        203
      ],
      "accounts": [
        {
          "name": "oracle",
          "signer": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "listedMarket",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "yesPrice",
          "type": "u64"
        },
        {
          "name": "fairPrice",
          "type": "u64"
        }
      ]
    },
    {
      "name": "repay",
      "docs": [
        "Repay debt. Anyone may repay any loan. Pass u64::MAX to repay in full."
      ],
      "discriminator": [
        234,
        103,
        67,
        82,
        208,
        234,
        219,
        166
      ],
      "accounts": [
        {
          "name": "payer",
          "signer": true
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "payerUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "setPoolConfig",
      "discriminator": [
        216,
        87,
        65,
        125,
        113,
        110,
        185,
        120
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "oracle",
          "type": "pubkey"
        },
        {
          "name": "rates",
          "type": {
            "defined": {
              "name": "rateModel"
            }
          }
        }
      ]
    },
    {
      "name": "settleResolvedLoan",
      "docs": [
        "Redeem all resolved collateral and escrowed outcomes, repaying debt before",
        "leaving any surplus in the owner's backing account. No price/oracle needed."
      ],
      "discriminator": [
        253,
        17,
        237,
        38,
        210,
        79,
        239,
        228
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pmMarket",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "usdcMint",
          "relations": [
            "pool"
          ]
        },
        {
          "name": "yesMint",
          "writable": true
        },
        {
          "name": "noMint",
          "writable": true
        },
        {
          "name": "pmVault",
          "writable": true
        },
        {
          "name": "userYes",
          "writable": true
        },
        {
          "name": "userNo",
          "writable": true
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "pmProgram",
          "address": "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": []
    },
    {
      "name": "updateMarket",
      "discriminator": [
        153,
        39,
        2,
        197,
        179,
        50,
        199,
        217
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "listedMarket",
          "writable": true
        }
      ],
      "args": [
        {
          "name": "params",
          "type": {
            "defined": {
              "name": "riskParams"
            }
          }
        },
        {
          "name": "paused",
          "type": "bool"
        }
      ]
    },
    {
      "name": "withdraw",
      "discriminator": [
        183,
        18,
        70,
        156,
        148,
        109,
        161,
        34
      ],
      "accounts": [
        {
          "name": "lender",
          "writable": true,
          "signer": true
        },
        {
          "name": "pool",
          "writable": true
        },
        {
          "name": "vault",
          "writable": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "lenderPosition",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  108,
                  101,
                  110,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "pool"
              },
              {
                "kind": "account",
                "path": "lender"
              }
            ]
          }
        },
        {
          "name": "userUsdc",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        },
        {
          "name": "systemProgram",
          "address": "11111111111111111111111111111111"
        }
      ],
      "args": [
        {
          "name": "shares",
          "type": "u128"
        }
      ]
    },
    {
      "name": "withdrawCollateral",
      "discriminator": [
        115,
        135,
        168,
        106,
        139,
        214,
        138,
        150
      ],
      "accounts": [
        {
          "name": "owner",
          "signer": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "listedMarket",
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pmMarket",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "userToken",
          "writable": true
        },
        {
          "name": "tokenProgram",
          "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
        }
      ],
      "args": [
        {
          "name": "amount",
          "type": "u64"
        }
      ]
    },
    {
      "name": "writeOffBadDebt",
      "docs": [
        "Admin removes debt that can never be repaid: the loan has no collateral",
        "left, or its side lost at resolution. Lenders absorb the loss."
      ],
      "discriminator": [
        166,
        5,
        239,
        3,
        173,
        87,
        155,
        155
      ],
      "accounts": [
        {
          "name": "admin",
          "signer": true,
          "relations": [
            "pool"
          ]
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "loan"
          ]
        },
        {
          "name": "pmMarket",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "lenderPosition",
      "discriminator": [
        165,
        98,
        244,
        204,
        209,
        158,
        88,
        19
      ]
    },
    {
      "name": "listedMarket",
      "discriminator": [
        47,
        212,
        62,
        226,
        90,
        97,
        209,
        121
      ]
    },
    {
      "name": "loan",
      "discriminator": [
        20,
        195,
        70,
        117,
        165,
        227,
        182,
        1
      ]
    },
    {
      "name": "pool",
      "discriminator": [
        241,
        154,
        109,
        4,
        17,
        177,
        109,
        188
      ]
    }
  ],
  "events": [
    {
      "name": "badDebtWrittenOff",
      "discriminator": [
        236,
        46,
        22,
        26,
        81,
        51,
        171,
        41
      ]
    },
    {
      "name": "borrowed",
      "discriminator": [
        225,
        182,
        241,
        78,
        34,
        145,
        253,
        230
      ]
    },
    {
      "name": "liquidated",
      "discriminator": [
        231,
        57,
        55,
        75,
        0,
        170,
        246,
        68
      ]
    },
    {
      "name": "pricePushed",
      "discriminator": [
        82,
        163,
        38,
        13,
        83,
        94,
        115,
        118
      ]
    },
    {
      "name": "repaid",
      "discriminator": [
        38,
        248,
        231,
        7,
        150,
        164,
        172,
        23
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "mathOverflow",
      "msg": "Math overflow"
    },
    {
      "code": 6001,
      "name": "zeroAmount",
      "msg": "Amount must be greater than zero"
    },
    {
      "code": 6002,
      "name": "notPmAmmMarket",
      "msg": "Account is not a pm-AMM market"
    },
    {
      "code": 6003,
      "name": "collateralMintMismatch",
      "msg": "pm-AMM market collateral mint does not match the pool mint"
    },
    {
      "code": 6004,
      "name": "wrongOutcomeMint",
      "msg": "Token mint does not match the market's YES/NO mint"
    },
    {
      "code": 6005,
      "name": "invalidSide",
      "msg": "Invalid side: use 1 for YES or 2 for NO"
    },
    {
      "code": 6006,
      "name": "invalidParams",
      "msg": "Invalid risk parameters"
    },
    {
      "code": 6007,
      "name": "marketPaused",
      "msg": "Market is paused"
    },
    {
      "code": 6008,
      "name": "marketResolved",
      "msg": "Market already resolved"
    },
    {
      "code": 6009,
      "name": "borrowCutoff",
      "msg": "Borrowing is closed for this market (past the borrow cutoff)"
    },
    {
      "code": 6010,
      "name": "stalePrice",
      "msg": "Price is stale; wait for the keeper to push a fresh price"
    },
    {
      "code": 6011,
      "name": "invalidPrice",
      "msg": "Price must be between 0 and 1,000,000"
    },
    {
      "code": 6012,
      "name": "exceedsLtv",
      "msg": "Borrow exceeds the allowed loan-to-value"
    },
    {
      "code": 6013,
      "name": "debtCeiling",
      "msg": "Borrow exceeds the market debt ceiling"
    },
    {
      "code": 6014,
      "name": "insufficientLiquidity",
      "msg": "Not enough liquidity in the pool"
    },
    {
      "code": 6015,
      "name": "insufficientCollateral",
      "msg": "Not enough collateral"
    },
    {
      "code": 6016,
      "name": "insufficientShares",
      "msg": "Not enough lender shares"
    },
    {
      "code": 6017,
      "name": "loanHealthy",
      "msg": "Loan is healthy and cannot be liquidated"
    },
    {
      "code": 6018,
      "name": "noDebt",
      "msg": "Loan has no debt"
    },
    {
      "code": 6019,
      "name": "notBadDebt",
      "msg": "Loan still has collateral value; liquidate instead of writing off"
    },
    {
      "code": 6020,
      "name": "unauthorized",
      "msg": "unauthorized"
    },
    {
      "code": 6021,
      "name": "slippageExceeded",
      "msg": "Liquidation would seize less than the minimum requested"
    },
    {
      "code": 6022,
      "name": "priceDivergence",
      "msg": "pm-AMM price and CoinGecko fair price diverge too much; borrowing is paused"
    }
  ],
  "types": [
    {
      "name": "badDebtWrittenOff",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "loan",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "borrowed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "loan",
            "type": "pubkey"
          },
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "debt",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "lenderPosition",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "shares",
            "type": "u128"
          }
        ]
      }
    },
    {
      "name": "liquidated",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "loan",
            "type": "pubkey"
          },
          {
            "name": "liquidator",
            "type": "pubkey"
          },
          {
            "name": "repaid",
            "type": "u64"
          },
          {
            "name": "seized",
            "type": "u64"
          },
          {
            "name": "price",
            "type": "u64"
          },
          {
            "name": "forced",
            "type": "bool"
          }
        ]
      }
    },
    {
      "name": "listedMarket",
      "docs": [
        "A pm-AMM market accepted as collateral."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "pmMarket",
            "type": "pubkey"
          },
          {
            "name": "yesMint",
            "type": "pubkey"
          },
          {
            "name": "noMint",
            "type": "pubkey"
          },
          {
            "name": "yesVault",
            "type": "pubkey"
          },
          {
            "name": "noVault",
            "type": "pubkey"
          },
          {
            "name": "endTs",
            "type": "i64"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "paused",
            "type": "bool"
          },
          {
            "name": "params",
            "type": {
              "defined": {
                "name": "riskParams"
              }
            }
          },
          {
            "name": "yesPrice",
            "docs": [
              "Last pushed YES price, 6 decimals (1_000_000 = 1 USDC)."
            ],
            "type": "u64"
          },
          {
            "name": "yesEma",
            "docs": [
              "EMA of pushed YES prices, 6 decimals."
            ],
            "type": "u64"
          },
          {
            "name": "fairPrice",
            "docs": [
              "CoinGecko-derived fair YES price, 6 decimals:",
              "Φ((ln(S/K) − σ²T/2) / (σ√T)), computed off-chain by the keeper."
            ],
            "type": "u64"
          },
          {
            "name": "priceTs",
            "type": "i64"
          },
          {
            "name": "totalDebtShares",
            "type": "u128"
          }
        ]
      }
    },
    {
      "name": "loan",
      "docs": [
        "One isolated loan: (owner, market, side)."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "listedMarket",
            "type": "pubkey"
          },
          {
            "name": "side",
            "docs": [
              "1 = YES, 2 = NO"
            ],
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "collateral",
            "docs": [
              "Outcome tokens locked, 6 decimals."
            ],
            "type": "u64"
          },
          {
            "name": "debtShares",
            "docs": [
              "Debt in pool shares; debt = shares * borrow_index / WAD."
            ],
            "type": "u128"
          }
        ]
      }
    },
    {
      "name": "pool",
      "docs": [
        "One USDC lending pool."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "admin",
            "type": "pubkey"
          },
          {
            "name": "oracle",
            "docs": [
              "Key allowed to push pm-AMM prices."
            ],
            "type": "pubkey"
          },
          {
            "name": "usdcMint",
            "type": "pubkey"
          },
          {
            "name": "vault",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "vaultBump",
            "type": "u8"
          },
          {
            "name": "cash",
            "docs": [
              "USDC held in the vault, tracked internally (donations are ignored)."
            ],
            "type": "u64"
          },
          {
            "name": "reserves",
            "docs": [
              "Protocol share of accrued interest. Part of `cash` once repaid."
            ],
            "type": "u64"
          },
          {
            "name": "totalLenderShares",
            "type": "u128"
          },
          {
            "name": "totalDebtShares",
            "type": "u128"
          },
          {
            "name": "borrowIndex",
            "docs": [
              "Borrow index, WAD-scaled. Starts at 1.0."
            ],
            "type": "u128"
          },
          {
            "name": "lastAccrualTs",
            "type": "i64"
          },
          {
            "name": "rates",
            "type": {
              "defined": {
                "name": "rateModel"
              }
            }
          }
        ]
      }
    },
    {
      "name": "pricePushed",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "listedMarket",
            "type": "pubkey"
          },
          {
            "name": "yesPrice",
            "type": "u64"
          },
          {
            "name": "yesEma",
            "type": "u64"
          },
          {
            "name": "fairPrice",
            "type": "u64"
          },
          {
            "name": "ts",
            "type": "i64"
          }
        ]
      }
    },
    {
      "name": "rateModel",
      "docs": [
        "Utilization-based (kinked) borrow-rate model. All values in basis points per year."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "baseBps",
            "type": "u32"
          },
          {
            "name": "slope1Bps",
            "type": "u32"
          },
          {
            "name": "slope2Bps",
            "type": "u32"
          },
          {
            "name": "optimalUtilBps",
            "type": "u32"
          },
          {
            "name": "reserveFactorBps",
            "type": "u32"
          }
        ]
      }
    },
    {
      "name": "repaid",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "loan",
            "type": "pubkey"
          },
          {
            "name": "payer",
            "type": "pubkey"
          },
          {
            "name": "amount",
            "type": "u64"
          },
          {
            "name": "debt",
            "type": "u64"
          }
        ]
      }
    },
    {
      "name": "riskParams",
      "docs": [
        "Per-market risk parameters, set by the admin at listing."
      ],
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "maxLtvBps",
            "type": "u16"
          },
          {
            "name": "liqThresholdBps",
            "type": "u16"
          },
          {
            "name": "liqBonusBps",
            "type": "u16"
          },
          {
            "name": "closeFactorBps",
            "type": "u16"
          },
          {
            "name": "emaAlphaBps",
            "type": "u16"
          },
          {
            "name": "maxDivergenceBps",
            "docs": [
              "Max allowed gap between pm-AMM spot and the CoinGecko fair price",
              "(bps of 1 USDC) before borrowing and collateral withdrawal pause."
            ],
            "type": "u16"
          },
          {
            "name": "ltvRampSecs",
            "docs": [
              "LTV falls linearly to 0 over this window, ending at the borrow cutoff."
            ],
            "type": "i64"
          },
          {
            "name": "borrowCutoffSecs",
            "docs": [
              "No new borrowing after `end_ts - borrow_cutoff_secs`."
            ],
            "type": "i64"
          },
          {
            "name": "closeBufferSecs",
            "docs": [
              "Any loan still open after `end_ts - close_buffer_secs` can be liquidated."
            ],
            "type": "i64"
          },
          {
            "name": "maxStalenessSecs",
            "type": "i64"
          },
          {
            "name": "debtCeiling",
            "docs": [
              "Max total debt (USDC, 6 decimals) for this market."
            ],
            "type": "u64"
          }
        ]
      }
    }
  ]
};
