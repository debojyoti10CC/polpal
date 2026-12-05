/**
 * Program IDL in camelCase format in order to be used in JS/TS.
 *
 * Note that this is only a type helper and is not the actual IDL. The original
 * IDL can be found at `target/idl/prediction_credit.json`.
 */
export type PredictionCredit = {
  "address": "BZFi63oBcx3tN9aSWWAVyF6zAYNC3XWxYtCaugeZ9uFc",
  "metadata": {
    "name": "predictionCredit",
    "version": "0.1.0",
    "spec": "0.1.0"
  },
  "instructions": [
    {
      "name": "borrowCredit",
      "discriminator": [
        51,
        109,
        4,
        251,
        34,
        248,
        148,
        25
      ],
      "accounts": [
        {
          "name": "owner",
          "docs": [
            "settlement is permissionless and loss finalization requires the pool admin."
          ],
          "writable": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "config.pool",
                "account": "config"
              }
            ]
          },
          "relations": [
            "position"
          ]
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "trader",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "authority",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "config",
            "listedMarket"
          ]
        },
        {
          "name": "lendingVault",
          "writable": true
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "pmMarket",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "escrowBacking",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  99,
                  107,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "wrapperConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "config.backing_mint",
                "account": "config"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "wrappedMint",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  105,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "wrapperConfig"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "wrapperVault",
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
                "path": "wrapperConfig"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "creditBalance",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  108,
                  97,
                  110,
                  99,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "wrapperConfig"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "lendingProgram",
          "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
        },
        {
          "name": "wrapperProgram",
          "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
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
          "signer": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "position"
        },
        {
          "name": "trader",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "pool",
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "listedMarket",
          "relations": [
            "position"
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
          "name": "escrowYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  121,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "escrowNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  110,
                  111
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "lendingProgram",
          "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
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
      "name": "finalizeLoss",
      "docs": [
        "Only admin can realize an actual loss, after resolution and complete recovery.",
        "The owner need not cooperate. A defaulted position can never withdraw/reborrow."
      ],
      "discriminator": [
        32,
        219,
        119,
        32,
        5,
        125,
        9,
        249
      ],
      "accounts": [
        {
          "name": "funds",
          "accounts": [
            {
              "name": "owner",
              "docs": [
                "settlement is permissionless and loss finalization requires the pool admin."
              ],
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "config",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.pool",
                    "account": "config"
                  }
                ]
              },
              "relations": [
                "position"
              ]
            },
            {
              "name": "position",
              "writable": true
            },
            {
              "name": "trader",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      116,
                      114,
                      97,
                      100,
                      101,
                      114
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "authority",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      97,
                      117,
                      116,
                      104,
                      111,
                      114,
                      105,
                      116,
                      121
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config"
                  }
                ]
              }
            },
            {
              "name": "pool",
              "writable": true,
              "relations": [
                "config",
                "listedMarket"
              ]
            },
            {
              "name": "lendingVault",
              "writable": true
            },
            {
              "name": "listedMarket",
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "pmMarket",
              "writable": true,
              "relations": [
                "listedMarket"
              ]
            },
            {
              "name": "loan",
              "writable": true
            },
            {
              "name": "escrowBacking",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      99,
                      107,
                      105,
                      110,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "wrapperConfig",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.backing_mint",
                    "account": "config"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrappedMint",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      109,
                      105,
                      110,
                      116
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrapperVault",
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
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "creditBalance",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      108,
                      97,
                      110,
                      99,
                      101
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  },
                  {
                    "kind": "account",
                    "path": "trader"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "lendingProgram",
              "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
            },
            {
              "name": "wrapperProgram",
              "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
            },
            {
              "name": "tokenProgram",
              "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
            },
            {
              "name": "systemProgram",
              "address": "11111111111111111111111111111111"
            }
          ]
        },
        {
          "name": "admin",
          "signer": true
        },
        {
          "name": "escrowYes",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  121,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        },
        {
          "name": "escrowNo",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  110,
                  111
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        }
      ],
      "args": []
    },
    {
      "name": "initialize",
      "discriminator": [
        175,
        175,
        109,
        31,
        13,
        152,
        155,
        237
      ],
      "accounts": [
        {
          "name": "admin",
          "writable": true,
          "signer": true
        },
        {
          "name": "pool"
        },
        {
          "name": "backingMint"
        },
        {
          "name": "config",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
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
          "name": "authority",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "wrapperConfig",
          "writable": true
        },
        {
          "name": "wrappedMint",
          "writable": true
        },
        {
          "name": "wrapperVault",
          "writable": true
        },
        {
          "name": "wrapperProgram",
          "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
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
      "args": []
    },
    {
      "name": "openPosition",
      "discriminator": [
        135,
        128,
        47,
        77,
        15,
        152,
        240,
        49
      ],
      "accounts": [
        {
          "name": "owner",
          "writable": true,
          "signer": true
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "config.pool",
                "account": "config"
              }
            ]
          }
        },
        {
          "name": "listedMarket"
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "trader",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "backingMint"
        },
        {
          "name": "yesMint"
        },
        {
          "name": "noMint"
        },
        {
          "name": "escrowBacking",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  99,
                  107,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "escrowYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  121,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "escrowNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  110,
                  111
                ]
              },
              {
                "kind": "account",
                "path": "position"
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
          "name": "side",
          "type": "u8"
        }
      ]
    },
    {
      "name": "repayCredit",
      "docs": [
        "Return unused restricted credit to the lending pool, debt first."
      ],
      "discriminator": [
        38,
        113,
        240,
        182,
        109,
        179,
        154,
        245
      ],
      "accounts": [
        {
          "name": "owner",
          "docs": [
            "settlement is permissionless and loss finalization requires the pool admin."
          ],
          "writable": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "config.pool",
                "account": "config"
              }
            ]
          },
          "relations": [
            "position"
          ]
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "trader",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "authority",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "config",
            "listedMarket"
          ]
        },
        {
          "name": "lendingVault",
          "writable": true
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "pmMarket",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "escrowBacking",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  99,
                  107,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "wrapperConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "config.backing_mint",
                "account": "config"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "wrappedMint",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  105,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "wrapperConfig"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "wrapperVault",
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
                "path": "wrapperConfig"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "creditBalance",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  108,
                  97,
                  110,
                  99,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "wrapperConfig"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "lendingProgram",
          "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
        },
        {
          "name": "wrapperProgram",
          "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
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
      "name": "repayWallet",
      "docs": [
        "Borrowers can top up a loss or interest from their wallet, without buying credit."
      ],
      "discriminator": [
        61,
        9,
        214,
        196,
        117,
        186,
        187,
        121
      ],
      "accounts": [
        {
          "name": "funds",
          "accounts": [
            {
              "name": "owner",
              "docs": [
                "settlement is permissionless and loss finalization requires the pool admin."
              ],
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "config",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.pool",
                    "account": "config"
                  }
                ]
              },
              "relations": [
                "position"
              ]
            },
            {
              "name": "position",
              "writable": true
            },
            {
              "name": "trader",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      116,
                      114,
                      97,
                      100,
                      101,
                      114
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "authority",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      97,
                      117,
                      116,
                      104,
                      111,
                      114,
                      105,
                      116,
                      121
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config"
                  }
                ]
              }
            },
            {
              "name": "pool",
              "writable": true,
              "relations": [
                "config",
                "listedMarket"
              ]
            },
            {
              "name": "lendingVault",
              "writable": true
            },
            {
              "name": "listedMarket",
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "pmMarket",
              "writable": true,
              "relations": [
                "listedMarket"
              ]
            },
            {
              "name": "loan",
              "writable": true
            },
            {
              "name": "escrowBacking",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      99,
                      107,
                      105,
                      110,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "wrapperConfig",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.backing_mint",
                    "account": "config"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrappedMint",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      109,
                      105,
                      110,
                      116
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrapperVault",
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
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "creditBalance",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      108,
                      97,
                      110,
                      99,
                      101
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  },
                  {
                    "kind": "account",
                    "path": "trader"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "lendingProgram",
              "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
            },
            {
              "name": "wrapperProgram",
              "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
            },
            {
              "name": "tokenProgram",
              "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
            },
            {
              "name": "systemProgram",
              "address": "11111111111111111111111111111111"
            }
          ]
        },
        {
          "name": "userBacking",
          "writable": true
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
      "name": "settle",
      "docs": [
        "Anyone may settle after resolution; every payout remains in escrow or repays debt."
      ],
      "discriminator": [
        175,
        42,
        185,
        87,
        144,
        131,
        102,
        212
      ],
      "accounts": [
        {
          "name": "funds",
          "accounts": [
            {
              "name": "owner",
              "docs": [
                "settlement is permissionless and loss finalization requires the pool admin."
              ],
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "config",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.pool",
                    "account": "config"
                  }
                ]
              },
              "relations": [
                "position"
              ]
            },
            {
              "name": "position",
              "writable": true
            },
            {
              "name": "trader",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      116,
                      114,
                      97,
                      100,
                      101,
                      114
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "authority",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      97,
                      117,
                      116,
                      104,
                      111,
                      114,
                      105,
                      116,
                      121
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config"
                  }
                ]
              }
            },
            {
              "name": "pool",
              "writable": true,
              "relations": [
                "config",
                "listedMarket"
              ]
            },
            {
              "name": "lendingVault",
              "writable": true
            },
            {
              "name": "listedMarket",
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "pmMarket",
              "writable": true,
              "relations": [
                "listedMarket"
              ]
            },
            {
              "name": "loan",
              "writable": true
            },
            {
              "name": "escrowBacking",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      99,
                      107,
                      105,
                      110,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "wrapperConfig",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.backing_mint",
                    "account": "config"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrappedMint",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      109,
                      105,
                      110,
                      116
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrapperVault",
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
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "creditBalance",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      108,
                      97,
                      110,
                      99,
                      101
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  },
                  {
                    "kind": "account",
                    "path": "trader"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "lendingProgram",
              "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
            },
            {
              "name": "wrapperProgram",
              "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
            },
            {
              "name": "tokenProgram",
              "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
            },
            {
              "name": "systemProgram",
              "address": "11111111111111111111111111111111"
            }
          ]
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "backingMint"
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
          "name": "escrowYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  121,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        },
        {
          "name": "escrowNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  110,
                  111
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        },
        {
          "name": "pmProgram",
          "address": "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"
        }
      ],
      "args": []
    },
    {
      "name": "sweepRecovery",
      "docs": [
        "Permissionless recovery also handles backing donated after settlement."
      ],
      "discriminator": [
        58,
        127,
        131,
        35,
        145,
        34,
        16,
        190
      ],
      "accounts": [
        {
          "name": "owner",
          "docs": [
            "settlement is permissionless and loss finalization requires the pool admin."
          ],
          "writable": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "config",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "config.pool",
                "account": "config"
              }
            ]
          },
          "relations": [
            "position"
          ]
        },
        {
          "name": "position",
          "writable": true
        },
        {
          "name": "trader",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  116,
                  114,
                  97,
                  100,
                  101,
                  114
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "authority",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  97,
                  117,
                  116,
                  104,
                  111,
                  114,
                  105,
                  116,
                  121
                ]
              },
              {
                "kind": "account",
                "path": "config"
              }
            ]
          }
        },
        {
          "name": "pool",
          "writable": true,
          "relations": [
            "config",
            "listedMarket"
          ]
        },
        {
          "name": "lendingVault",
          "writable": true
        },
        {
          "name": "listedMarket",
          "writable": true,
          "relations": [
            "position"
          ]
        },
        {
          "name": "pmMarket",
          "writable": true,
          "relations": [
            "listedMarket"
          ]
        },
        {
          "name": "loan",
          "writable": true
        },
        {
          "name": "escrowBacking",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  99,
                  107,
                  105,
                  110,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "position"
              }
            ]
          }
        },
        {
          "name": "wrapperConfig",
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  99,
                  111,
                  110,
                  102,
                  105,
                  103
                ]
              },
              {
                "kind": "account",
                "path": "config.backing_mint",
                "account": "config"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "wrappedMint",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  109,
                  105,
                  110,
                  116
                ]
              },
              {
                "kind": "account",
                "path": "wrapperConfig"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "wrapperVault",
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
                "path": "wrapperConfig"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "creditBalance",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  98,
                  97,
                  108,
                  97,
                  110,
                  99,
                  101
                ]
              },
              {
                "kind": "account",
                "path": "wrapperConfig"
              },
              {
                "kind": "account",
                "path": "trader"
              }
            ],
            "program": {
              "kind": "const",
              "value": [
                163,
                98,
                64,
                100,
                206,
                98,
                167,
                130,
                33,
                200,
                28,
                52,
                124,
                144,
                201,
                155,
                124,
                190,
                255,
                78,
                219,
                96,
                44,
                136,
                70,
                234,
                15,
                170,
                148,
                224,
                161,
                170
              ]
            }
          }
        },
        {
          "name": "lendingProgram",
          "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
        },
        {
          "name": "wrapperProgram",
          "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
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
      "args": []
    },
    {
      "name": "trade",
      "docs": [
        "0 = buy YES, 1 = buy NO, 2 = sell YES, 3 = sell NO.",
        "Only the position's listed market is allowed; outputs never reach the wallet."
      ],
      "discriminator": [
        178,
        144,
        26,
        216,
        241,
        187,
        206,
        130
      ],
      "accounts": [
        {
          "name": "funds",
          "accounts": [
            {
              "name": "owner",
              "docs": [
                "settlement is permissionless and loss finalization requires the pool admin."
              ],
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "config",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.pool",
                    "account": "config"
                  }
                ]
              },
              "relations": [
                "position"
              ]
            },
            {
              "name": "position",
              "writable": true
            },
            {
              "name": "trader",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      116,
                      114,
                      97,
                      100,
                      101,
                      114
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "authority",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      97,
                      117,
                      116,
                      104,
                      111,
                      114,
                      105,
                      116,
                      121
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config"
                  }
                ]
              }
            },
            {
              "name": "pool",
              "writable": true,
              "relations": [
                "config",
                "listedMarket"
              ]
            },
            {
              "name": "lendingVault",
              "writable": true
            },
            {
              "name": "listedMarket",
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "pmMarket",
              "writable": true,
              "relations": [
                "listedMarket"
              ]
            },
            {
              "name": "loan",
              "writable": true
            },
            {
              "name": "escrowBacking",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      99,
                      107,
                      105,
                      110,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "wrapperConfig",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.backing_mint",
                    "account": "config"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrappedMint",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      109,
                      105,
                      110,
                      116
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrapperVault",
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
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "creditBalance",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      108,
                      97,
                      110,
                      99,
                      101
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  },
                  {
                    "kind": "account",
                    "path": "trader"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "lendingProgram",
              "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
            },
            {
              "name": "wrapperProgram",
              "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
            },
            {
              "name": "tokenProgram",
              "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
            },
            {
              "name": "systemProgram",
              "address": "11111111111111111111111111111111"
            }
          ]
        },
        {
          "name": "backingMint"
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
          "name": "escrowYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  121,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        },
        {
          "name": "escrowNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  110,
                  111
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        },
        {
          "name": "daoBacking",
          "writable": true
        },
        {
          "name": "creatorBacking",
          "writable": true
        },
        {
          "name": "pmProgram",
          "address": "GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y"
        }
      ],
      "args": [
        {
          "name": "direction",
          "type": "u8"
        },
        {
          "name": "amount",
          "type": "u64"
        },
        {
          "name": "minOutput",
          "type": "u64"
        }
      ]
    },
    {
      "name": "withdraw",
      "docs": [
        "Close a fully repaid position, returning collateral, profit, tokens and escrow rent."
      ],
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
          "name": "funds",
          "accounts": [
            {
              "name": "owner",
              "docs": [
                "settlement is permissionless and loss finalization requires the pool admin."
              ],
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "config",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.pool",
                    "account": "config"
                  }
                ]
              },
              "relations": [
                "position"
              ]
            },
            {
              "name": "position",
              "writable": true
            },
            {
              "name": "trader",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      116,
                      114,
                      97,
                      100,
                      101,
                      114
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "authority",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      97,
                      117,
                      116,
                      104,
                      111,
                      114,
                      105,
                      116,
                      121
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config"
                  }
                ]
              }
            },
            {
              "name": "pool",
              "writable": true,
              "relations": [
                "config",
                "listedMarket"
              ]
            },
            {
              "name": "lendingVault",
              "writable": true
            },
            {
              "name": "listedMarket",
              "writable": true,
              "relations": [
                "position"
              ]
            },
            {
              "name": "pmMarket",
              "writable": true,
              "relations": [
                "listedMarket"
              ]
            },
            {
              "name": "loan",
              "writable": true
            },
            {
              "name": "escrowBacking",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      99,
                      107,
                      105,
                      110,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "position"
                  }
                ]
              }
            },
            {
              "name": "wrapperConfig",
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      99,
                      111,
                      110,
                      102,
                      105,
                      103
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "config.backing_mint",
                    "account": "config"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrappedMint",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      109,
                      105,
                      110,
                      116
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "wrapperVault",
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
                    "path": "wrapperConfig"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "creditBalance",
              "writable": true,
              "pda": {
                "seeds": [
                  {
                    "kind": "const",
                    "value": [
                      98,
                      97,
                      108,
                      97,
                      110,
                      99,
                      101
                    ]
                  },
                  {
                    "kind": "account",
                    "path": "wrapperConfig"
                  },
                  {
                    "kind": "account",
                    "path": "trader"
                  }
                ],
                "program": {
                  "kind": "const",
                  "value": [
                    163,
                    98,
                    64,
                    100,
                    206,
                    98,
                    167,
                    130,
                    33,
                    200,
                    28,
                    52,
                    124,
                    144,
                    201,
                    155,
                    124,
                    190,
                    255,
                    78,
                    219,
                    96,
                    44,
                    136,
                    70,
                    234,
                    15,
                    170,
                    148,
                    224,
                    161,
                    170
                  ]
                }
              }
            },
            {
              "name": "lendingProgram",
              "address": "5ek6w3HW8GXdMcdnWS6R8FtEZVHGvHb6gj5mMRqvuJcj"
            },
            {
              "name": "wrapperProgram",
              "address": "BznMEgKBBsKRRcXkomFQXJ4kfHe7mYDQt9vdxWCW8kch"
            },
            {
              "name": "tokenProgram",
              "address": "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"
            },
            {
              "name": "systemProgram",
              "address": "11111111111111111111111111111111"
            }
          ]
        },
        {
          "name": "collateralVault",
          "writable": true
        },
        {
          "name": "escrowYes",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  121,
                  101,
                  115
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        },
        {
          "name": "escrowNo",
          "writable": true,
          "pda": {
            "seeds": [
              {
                "kind": "const",
                "value": [
                  110,
                  111
                ]
              },
              {
                "kind": "account",
                "path": "funds.position",
                "account": "creditFunds"
              }
            ]
          }
        },
        {
          "name": "userBacking",
          "writable": true
        },
        {
          "name": "userYes",
          "writable": true
        },
        {
          "name": "userNo",
          "writable": true
        }
      ],
      "args": []
    }
  ],
  "accounts": [
    {
      "name": "position",
      "discriminator": [
        170,
        188,
        143,
        228,
        122,
        64,
        247,
        208
      ]
    },
    {
      "name": "prediction_credit::Config",
      "discriminator": [
        155,
        12,
        170,
        224,
        30,
        250,
        204,
        130
      ]
    }
  ],
  "errors": [
    {
      "code": 6000,
      "name": "zeroAmount",
      "msg": "Amount and minimum output must be positive"
    },
    {
      "code": 6001,
      "name": "invalidSide",
      "msg": "Invalid side or direction"
    },
    {
      "code": 6002,
      "name": "wrongAccount",
      "msg": "Unexpected account"
    },
    {
      "code": 6003,
      "name": "marketPaused",
      "msg": "Market is paused"
    },
    {
      "code": 6004,
      "name": "marketClosed",
      "msg": "Market is resolved or expired"
    },
    {
      "code": 6005,
      "name": "unauthorized",
      "msg": "Owner signature required"
    },
    {
      "code": 6006,
      "name": "positionClosed",
      "msg": "Position is settled or closed"
    },
    {
      "code": 6007,
      "name": "outstandingDebt",
      "msg": "Repay debt before withdrawing"
    },
    {
      "code": 6008,
      "name": "unsweptAssets",
      "msg": "Settle and sweep all assets before recording a loss"
    }
  ],
  "types": [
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
      "name": "position",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "owner",
            "type": "pubkey"
          },
          {
            "name": "config",
            "type": "pubkey"
          },
          {
            "name": "listedMarket",
            "type": "pubkey"
          },
          {
            "name": "side",
            "type": "u8"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "traderBump",
            "type": "u8"
          },
          {
            "name": "settled",
            "type": "bool"
          },
          {
            "name": "closed",
            "type": "bool"
          },
          {
            "name": "defaulted",
            "type": "bool"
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
    },
    {
      "name": "prediction_credit::Config",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "pool",
            "type": "pubkey"
          },
          {
            "name": "backingMint",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          },
          {
            "name": "authorityBump",
            "type": "u8"
          }
        ]
      }
    },
    {
      "name": "restricted_usdc::Config",
      "type": {
        "kind": "struct",
        "fields": [
          {
            "name": "authority",
            "type": "pubkey"
          },
          {
            "name": "backingMint",
            "type": "pubkey"
          },
          {
            "name": "bump",
            "type": "u8"
          }
        ]
      }
    }
  ]
};
