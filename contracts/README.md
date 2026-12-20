# PAYNIX contracts workspace

Isolated Hardhat 3 + FHEVM workspace for PAYNIX smart-contract development. It is independent of the root Next.js application and has its own dependencies, configuration, and local FHEVM testing setup.

This workspace contains the official `FHECounter` toolchain-verification example and the `ConfidentialPayroll` commitment registry. It remains isolated from the root application; no browser integration exists yet.

## Verified upstream setup

Based on the maintained official template [`zama-ai/fhevm-hardhat-template`](https://github.com/zama-ai/fhevm-hardhat-template) (Hardhat 3 migration merged 2026-12-14) and the official Hardhat guide: <https://docs.zama.org/protocol/solidity-guides/hardhat/installation>.

Requirements:

- Node.js `>=22.23.4`; use a supported LTS line such as Node 22.23.4+ or Node 24.x (avoid odd/EOL releases such as Node 23)
- npm `>=10`
- ESM package (`"type": "module"`), required by Hardhat 3

This workspace is pinned to Node `24.24.0` in `.node-version` for version managers. Local verification used Node `24.24.0` and npm `11.21.3` with no engine warnings.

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
npm ci
npm run compile
npm run build:ts
npm test
```

The plugin runs a local cleartext FHEVM stack on the in-process Hardhat network for tests. The default in-process network disables the EIP-7825 per-transaction gas cap so the maximum-size payroll tests can run; this does not change `localhost` or BSC Testnet configuration. `FHECounter` and `ConfidentialPayroll` inherit `ZamaMultiChainConfig`, which supports BSC Testnet chain ID `97` and local chain ID `31337`.

## BNB Smart Chain Testnet configuration

`hardhat.config.ts` includes a `bscTestnet` network entry with chain ID `97`. Credentials are read lazily from Hardhat's keystore via `configVariable` and are not stored in this repository:

```sh
npx hardhat keystore set BSC_TESTNET_RPC_URL
npx hardhat keystore set BSC_TESTNET_PRIVATE_KEY
```

No deployment to BNB Smart Chain Testnet has been performed as part of this setup. Do not commit secrets or use real private keys.
