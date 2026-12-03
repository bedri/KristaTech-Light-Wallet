# KRISTA Lite (`@kristatech/light-wallet`)

Non-custodial, zero-sync SPV & Electrum WebSocket Light Wallet + PWA for **KristaTech (`KRISTA`)**, built with **Nuxt 4 (`ssr: false`) + Vue 3.5 + TypeScript + Tailwind CSS v4 + `@kristatech/sdk`**.

## Key Features

- **100% Client-Side Key Custody**: BIP39 (12/24 words), BIP44 (`KT...` / `kt...`), BIP-173 Native SegWit v0 (`kt1q...` / `tk1q...` / `ktrt1q...`), BIP86 Taproot (`kt1p...` / `tk1p...` / `ktrt1p...`), WIF/BIP38 (`6P...`) import, and Watch-Only (`xpub` / address) encrypted locally in `AES-256-GCM` (`PBKDF2-SHA256`).
- **Live Electrum WS + Explorer Failover**: Instant WebSocket subscriptions (`blockchain.headers.subscribe`, `blockchain.scripthash.subscribe`) with automatic `FailoverTransport` and multi-server tip consensus check.
- **Lock-Safe Spend Protection (Core v2.3.1.0 / Proto 71009)**: Clearly separates **Spendable**, **Locked** (PoL CLTV, Coin-Lock 250 KRISTA), **Immature** (100 blocks), and **Pending** balances so locked collateral is never spent accidentally.
- **SPV Merkle Proof Verification**: Verify any confirmed transaction independently against its block Merkle root.
- **BIP174 PSBT, Message Signing & BIP38 Tools** + **17-Language Plain-Language Glossary** powered by `@kristatech/sdk`.

## Commands

```bash
npm install
npm run typecheck
npm test            # Pure walletCore & 17-language UI tests
npm run test:e2e    # Live E2E test against isolated kristatechd -regtest + ElectrumServer
npm run generate    # Build static SPA + PWA bundle in .output/public
npm run dev         # Local dev server on http://127.0.0.1:27810
```
