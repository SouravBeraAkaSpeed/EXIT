# EXIT

An onchain market where customers collectively fund a competitor to a product they hate.

Companies decide what gets built. EXIT lets customers decide.

## Workspace

- `packages/contracts`: Hardhat Solidity project for `ExitMarket`.
- `apps/web`: Next.js marketplace using Reown AppKit, wagmi, viem and Tailwind.
- No database. The contract is the source of truth.
- Monad Testnet MON only. Test MON has no real value.

## Environment

Copy `.env.example` to `.env` at the repo root.

Required for deployment:

```bash
MONAD_TESTNET_RPC_URL=https://rpc.testnet.monad.xyz
PRIVATE_KEY=0x...
EXIT_TREASURY=0x...
MONADSCAN_API_KEY=...
VERIFY=true
```

Required for the web app:

```bash
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=...
NEXT_PUBLIC_EXIT_MARKET_ADDRESS=0x...
NEXT_PUBLIC_MONAD_TESTNET_RPC_URL=https://rpc.testnet.monad.xyz
PINATA_JWT=...
```

## Commands

```bash
pnpm install
pnpm contracts:compile
pnpm test
pnpm contracts:export
pnpm --filter @exit/web run lint
pnpm --filter @exit/web run build
pnpm dev
```

Deploy and export ABI/address:

```bash
pnpm deploy:monad
pnpm contracts:export
```

Create an accelerated onchain demo pool from the admin wallet:

```bash
pnpm demo:monad
```

Optional demo variables: `DEMO_PRODUCT`, `DEMO_PROBLEM`, `DEMO_REPLACEMENT`, `DEMO_REQUIREMENTS`, `DEMO_CATEGORY`, `DEMO_METADATA_URI`, `DEMO_METADATA_HASH`, `DEMO_COMMITMENT_MON`.

## Contract Rules

- Normal pools: 30 day build period plus 10 day final voting period.
- Admin demo pools: 60 second build period plus 30 second final voting period, permanently marked onchain.
- Fixed 10 percent treasury fee on successful pools.
- Contributors cannot become developers in the same pool.
- Developers cannot commit or vote in the same pool.
- Votes are weighted by total committed MON, including post-vote top-ups.
- Quorum passes at exactly 50 percent of committed MON participating.
- `None qualify` wins ties against projects.
- Project ties are resolved by earlier original submission.
- Failed pools use individual refunds.