# PAYNIX contracts workspace

Isolated Hardhat 3 + FHEVM workspace for PAYNIX smart-contract development. It is independent of the root Next.js application and has its own dependencies, configuration, and local FHEVM testing setup.

This workspace currently contains only the official `FHECounter` toolchain-verification example. No PAYNIX payroll contract or browser integration exists yet.

## Verified upstream setup

Based on the maintained official template [`zama-ai/fhevm-hardhat-template`](https://github.com/zama-ai/fhevm-hardhat-template) (Hardhat 3 migration merged 2026-12-14) and the official Hardhat guide: <https://docs.zama.org/protocol/solidity-guides/hardhat/installation>.

Requirements:

- Node.js `>=22.23.4`
- npm `>=10`
- ESM package (`"type": "module"`), required by Hardhat 3

Key dependency versions (pinned to the versions resolved in the maintained official template lockfile):

- `@fhevm/solidity` `0.14.9`
- `@fhevm/hardhat-plugin-v3` `0.14.1`
- `@fhevm/sdk` `0.14.9`
- `hardhat` `3.25.0`
- `@nomicfoundation/hardhat-toolbox-viem` `5.0.7`
- `@nomicfoundation/hardhat-ignition` `3.1.11`
- `viem` `2.55.19`
- `typescript` `6.0.3`
- Solidity `0.8.27`

The npm `latest` tags for `@fhevm/solidity`, `@fhevm/sdk`, and `@fhevm/hardhat-plugin-v3` are stale/older than the documented `0.14` line, so do not install those packages with `@latest`.

## Commands

```sh
npm install
npm run compile
npm run build:ts
npm test
```

The plugin runs a local cleartext FHEVM stack on the in-process Hardhat network for tests. `FHECounter` inherits `ZamaMultiChainConfig`, which supports BSC Testnet chain ID `97` and local chain ID `31337`.

## BNB Smart Chain Testnet configuration

`hardhat.config.ts` includes a `bscTestnet` network entry with chain ID `97`. Credentials are read lazily from Hardhat's keystore via `configVariable` and are not stored in this repository:

```sh
npx hardhat keystore set BSC_TESTNET_RPC_URL
npx hardhat keystore set BSC_TESTNET_PRIVATE_KEY
```

No deployment to BNB Smart Chain Testnet has been performed as part of this setup. Do not commit secrets or use real private keys.
