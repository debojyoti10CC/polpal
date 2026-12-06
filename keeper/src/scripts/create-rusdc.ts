/**
 * Create rUSDC: Rugo's devnet test dollar (classic SPL token, 6 decimals) with
 * Metaplex metadata so wallets and explorers show its name. The keeper wallet
 * is the mint authority; the keeper's /faucet endpoint mints test tokens.
 *
 *   npx tsx src/scripts/create-rusdc.ts [--mint-to <wallet>:<amount> ...] [--uri <json url>]
 *
 * DEVNET ONLY. Prints the new mint address; set it as USDC_MINT (keeper) and
 * VITE_USDC_MINT (app).
 */
import {
  Connection,
  Keypair,
  PublicKey,
  SystemProgram,
  SYSVAR_RENT_PUBKEY,
  Transaction,
  TransactionInstruction,
  sendAndConfirmTransaction,
} from "@solana/web3.js";
import {
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
  getMinimumBalanceForRentExemptMint,
} from "@solana/spl-token";
import { loadKeypair } from "../config";

const METADATA_PROGRAM = new PublicKey("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");
const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";

function str(s: string) {
  const b = Buffer.from(s, "utf8");
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length);
  return Buffer.concat([len, b]);
}

/** Metaplex CreateMetadataAccountV3 (discriminator 33), encoded by hand. */
function createMetadataIx(mint: PublicKey, authority: PublicKey, name: string, symbol: string, uri: string) {
  const [metadata] = PublicKey.findProgramAddressSync(
    [Buffer.from("metadata"), METADATA_PROGRAM.toBuffer(), mint.toBuffer()],
    METADATA_PROGRAM,
  );
  const fee = Buffer.alloc(2); // seller_fee_basis_points = 0
  const data = Buffer.concat([
    Buffer.from([33]),
    str(name),
    str(symbol),
    str(uri),
    fee,
    Buffer.from([0, 0, 0]), // creators, collection, uses: None
    Buffer.from([1]), // is_mutable
    Buffer.from([0]), // collection_details: None
  ]);
  return new TransactionInstruction({
    programId: METADATA_PROGRAM,
    keys: [
      { pubkey: metadata, isSigner: false, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: authority, isSigner: true, isWritable: true },
      { pubkey: authority, isSigner: true, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
      { pubkey: SYSVAR_RENT_PUBKEY, isSigner: false, isWritable: false },
    ],
    data,
  });
}

async function main() {
  const argv = process.argv.slice(2);
  const uri = argv.includes("--uri") ? argv[argv.indexOf("--uri") + 1] : "";
  const mintTo: [PublicKey, number][] = [];
  argv.forEach((a, i) => {
    if (a !== "--mint-to") return;
    const [w, amt] = argv[i + 1].split(":");
    mintTo.push([new PublicKey(w), Number(amt)]);
  });

  const connection = new Connection(process.env.RPC_URL || "https://api.devnet.solana.com", "confirmed");
  if ((await connection.getGenesisHash()) !== DEVNET_GENESIS) throw new Error("RPC_URL is not Solana devnet");
  const admin = loadKeypair(process.env.ADMIN_KEYPAIR || "./keeper-wallet.json");
  const mint = Keypair.generate();

  const tx = new Transaction().add(
    SystemProgram.createAccount({
      fromPubkey: admin.publicKey,
      newAccountPubkey: mint.publicKey,
      lamports: await getMinimumBalanceForRentExemptMint(connection),
      space: MINT_SIZE,
      programId: TOKEN_PROGRAM_ID,
    }),
    createInitializeMint2Instruction(mint.publicKey, 6, admin.publicKey, null),
    createMetadataIx(mint.publicKey, admin.publicKey, "Rugo USD (devnet)", "rUSDC", uri),
  );
  for (const [owner, amount] of mintTo) {
    const ata = getAssociatedTokenAddressSync(mint.publicKey, owner, true);
    tx.add(
      createAssociatedTokenAccountIdempotentInstruction(admin.publicKey, ata, owner, mint.publicKey),
      createMintToInstruction(mint.publicKey, ata, admin.publicKey, BigInt(Math.round(amount * 1e6))),
    );
  }
  const sig = await sendAndConfirmTransaction(connection, tx, [admin, mint]);
  console.log(`rUSDC mint ${mint.publicKey.toBase58()}`);
  console.log(`signature  ${sig}`);
  for (const [owner, amount] of mintTo) console.log(`minted     ${amount} rUSDC to ${owner.toBase58()}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
