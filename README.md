# EXIT

> An onchain market where customers collectively fund a competitor to a product they hate.

**Companies decide what gets built. EXIT lets customers decide.**

EXIT is a Monad Testnet hackathon project for turning customer frustration into a fundable onchain demand signal. Instead of complaints disappearing into social feeds, users create an exit pool for a product they want replaced, commit testnet MON behind a clear replacement spec, and let developers compete to build the better alternative.

This repository was built for the Build Anything Spark hackathon. It uses Monad Testnet MON only for hackathon demonstration purposes. Testnet MON has no real value. A production/live deployment path comes after the hackathon and, ideally, after winning.

## Why EXIT Exists

People hate products every day: locked exports, predatory pricing, abandoned roadmaps, hostile support, and platforms that know users have nowhere else to go.

The problem is not that users lack opinions. The problem is that builders cannot tell which complaints represent real demand, and users cannot coordinate capital around the replacements they actually want.

EXIT changes that.

- Users describe the product they want to replace.
- Contributors commit testnet MON to prove demand.
- Developers submit competing replacements.
- Contributors vote with commitment-weighted power.
- If a project wins, the builder gets paid.
- If nothing qualifies, contributors can refund.

## Hackathon Status

EXIT is currently deployed for hackathon judging on Monad Testnet.

| Item | Value |
| --- | --- |
| Network | Monad Testnet |
| Chain ID | `10143` |
| Currency | Testnet `MON` |
| Contract | `0xE651b144c78E58454E62578a495dE47bDBbFAD64` |
| Explorer | https://testnet.monadscan.com/address/0xE651b144c78E58454E62578a495dE47bDBbFAD64#code |
| Status | Testnet-only hackathon build |

## Core Flow

1. A user creates an exit pool for a product or company they want replaced.
2. Contributors commit Monad Testnet MON to the pool.
3. Developers register and submit replacement projects.
4. Contributors vote for one submission or `None qualify`.
5. After the deadline, anyone can finalize the pool.
6. Successful pools pay 90% to the winning developer wallet and 10% to the EXIT treasury.
7. Failed pools let contributors claim refunds individually.

## What Makes It Onchain

EXIT does not use a database as the source of truth. The contract stores the pool lifecycle, contributions, developer registration, submissions, voting, finalization, payouts, and refunds.

IPFS is used for richer metadata through Pinata, while the contract stores metadata URIs and hashes so the market remains verifiable from chain state.

## Contract System

The production contract is:

```text
packages/contracts/contracts/ExitMarket.sol
```

Test-only receiver contracts are in:

```text
packages/contracts/contracts/mocks/ReceiverHarness.sol
```

Those mocks are used for failed transfer and reentrancy tests only. They are not part of the deployed product.

### Pool Lifecycle

Normal pools:

- 30 day build period.
- 10 day final voting period.
- Contributions and submissions freeze after the build deadline.
- Voting continues until the voting deadline.

Hackathon demo pools:

- 60 second build period.
- 30 second final voting period.
- Admin-only creation.
- Permanently labeled onchain as demo pools.

Demo pools exist so judges can see the full lifecycle quickly without waiting 40 days.

### Settlement Rules

- Contributors can vote for one submission or `None qualify`.
- Voting power equals total committed MON.
- Top-ups automatically increase the contributor's active vote weight.
- At least 50% of committed MON must participate for quorum.
- If quorum fails, no project is submitted, or `None qualify` wins, the pool fails.
- `None qualify` wins ties for safety.
- Project ties are resolved by earliest original submission.
- Successful finalization sends 90% to the winning developer and 10% to the treasury.
- Failed pools use individual refund claims to avoid unbounded payout loops.

## Web App

The web app is a working marketplace, not a landing page.

It includes:

- Marketplace tabs for Building, Final Voting, Ready to Finalize, Completed, and Failed pools.
- Search and category filtering.
- Pool creation with structured problem, replacement, requirements, metadata, and optional commitment.
- Wallet connection through Reown AppKit, wagmi, and viem.
- Pinata-backed IPFS metadata upload through a server-side route.
- Contributor commit and top-up flows.
- Developer registration and project submission flows.
- Role-aware voting.
- Finalization and refund states.
- Persistent Monad Testnet/test MON labeling.

## Repository Structure

```text
.
├── apps
│   └── web                 # Next.js app
├── packages
│   └── contracts           # Hardhat Solidity project
├── pnpm-workspace.yaml
└── package.json
```

## Tech Stack

- Solidity
- Hardhat
- OpenZeppelin
- Next.js
- TypeScript
- Tailwind CSS
- wagmi
- viem
- Reown AppKit
- Pinata/IPFS
- Monad Testnet

## Local Setup

Install dependencies:

```bash
pnpm install
```

Create a root `.env` file from `.env.example`.

```bash
cp .env.example .env
```

Required contract deployment variables:

```bash
MONAD_TESTNET_RPC_URL=https://testnet-rpc.monad.xyz
PRIVATE_KEY=0x...
EXIT_TREASURY=0x...
MONADSCAN_API_KEY=...
MONADSCAN_API_URL=https://api.etherscan.io/v2/api
VERIFY=true
```

Required web variables:

```bash
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=...
NEXT_PUBLIC_EXIT_MARKET_ADDRESS=0xE651b144c78E58454E62578a495dE47bDBbFAD64
NEXT_PUBLIC_MONAD_TESTNET_RPC_URL=https://testnet-rpc.monad.xyz
PINATA_JWT=...
```

Never commit `.env`. It contains private keys and API secrets.

## Vercel Deployment

EXIT is prepared for the standard Vercel GitHub flow.

When importing the GitHub repository into Vercel:

```text
Repository: SouravBeraAkaSpeed/EXIT
Framework Preset: Next.js
Root Directory: apps/web
Install Command: pnpm install
Build Command: pnpm run build
Output Directory: .next
```

Add only these environment variables to the Vercel web project:

```bash
NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=...
NEXT_PUBLIC_EXIT_MARKET_ADDRESS=0xE651b144c78E58454E62578a495dE47bDBbFAD64
NEXT_PUBLIC_MONAD_TESTNET_RPC_URL=https://testnet-rpc.monad.xyz
PINATA_JWT=...
```

`PINATA_JWT` is server-only and should be marked as a secret/sensitive value in Vercel.

Do not add these contract deployment variables to Vercel:

```bash
PRIVATE_KEY
EXIT_TREASURY
MONADSCAN_API_KEY
```

Those are only for local contract deployment and verification, not for the public web app.

## Commands

Compile contracts:

```bash
pnpm contracts:compile
```

Run contract tests:

```bash
pnpm test
```

Export ABI and deployed address into the web app:

```bash
pnpm contracts:export
```

Run the web app locally:

```bash
pnpm dev
```

Build the web app:

```bash
pnpm --filter @exit/web run build
```

Deploy the contract to Monad Testnet:

```bash
pnpm deploy:monad
pnpm contracts:export
```

Create a short hackathon demo pool:

```bash
pnpm demo:monad
```

## Test Coverage

The contract test suite covers:

- Normal and demo deadlines.
- Admin-only demo pool creation.
- Initial commitments and top-ups.
- Contributor/developer role exclusion.
- Submission creation and updates.
- Build deadline enforcement.
- Contribution-weighted voting.
- Vote changes and post-vote top-ups.
- Exact 50% quorum boundary.
- `None qualify` victory and tie behavior.
- Project tie resolution.
- Refund paths for failed pools.
- Exact 90/10 payout distribution.
- Double finalization and double refund prevention.
- Failed transfers and reentrancy attempts.

Current contract test result:

```text
9 passing
```

## Demo Notes

For a successful hackathon demo, use at least two wallets:

- Wallet A: contributor
- Wallet B: developer

The same wallet cannot be both contributor and developer in the same pool. This is intentional because contributors decide what qualifies, while developers compete for the payout.

Suggested demo:

1. Create a demo pool.
2. Commit testnet MON with Wallet A.
3. Join as developer with Wallet B.
4. Submit a replacement project with Wallet B.
5. Vote for the project with Wallet A.
6. Finalize after the demo voting deadline.

## Roadmap After The Hackathon

EXIT is testnet-only for the hackathon.

After validation and winning, the live version can add:

- Production deployment.
- Mainnet-ready legal and risk controls.
- Better anti-spam and pool discovery.
- Richer offchain metadata indexing.
- Optional milestone-based payouts.
- Reputation and proof-of-build history.
- Multi-asset commitments.
- Public analytics for categories, products, builders, and demand trends.

## Philosophy

EXIT is not a complaint board.

It is a coordination mechanism for credible exits.

When users hate a product enough to fund its replacement, builders should be able to see that demand, compete for it, and get paid by the people who asked for the alternative.
