# Cardano Wallets

Library for connecting cardano dApps to wallet browser extensions using [CIP-30](https://cips.cardano.org/cips/cip30/).

## Documentation

- [Docs index](./docs/index.md)
- [Product scope](./docs/product/prd.md)
- [Registry integration spec](./docs/spec/spec.md)

## Registry keys

`WalletKey.Exodus` is a typed alias for the string `exodus`. The existing connector selects `window.cardano[key]`; an empty supported-wallet list accepts any injected provider, and `addSupportedWallets` makes an explicit allowlist. The alias does not inject or adapt an Exodus provider, prove that a shipping Exodus extension exposes this namespace, or establish vendor CIP-30 conformance. Missing providers and declined connection requests remain errors.

```typescript
import CardanoWallets, { WalletKey } from '@koralabs/cardano-wallets';

CardanoWallets.addSupportedWallets([WalletKey.Exodus]);
// Requires a provider already registered as window.cardano.exodus.
await CardanoWallets.connect(WalletKey.Exodus);
```

No serialization, signing, submission or on-chain behavior changes are part of this key addition.

## Installation

Using npm:

```javascript
npm install @koralabs/cardano-wallets
```

## Usage:

#

## Connecting to a wallet

```javascript
import CardanoWallets from '@koralabs/cardano-wallets';

const walletKey = 'nami';
await CardanoWallets.connect(walletKey);

// Verify wallet's network is mainnet
const isMainnet = await CardanoWallets.isMainnet();
if (!isMainnet) {
    throw new Error('Wallet must be in Mainnet');
}

// verify wallet balance
const minimumBalanceNeeded = 100;
await CardanoWallets.verifyBalance(minimumBalanceNeeded);
```

## Verifying stake registration

`verifyStaking` checks current stake registration using an explicitly supplied scoped backend; it does not require pool delegation. CIP-30 supplies reward addresses but does not report pool delegation. No Blockfrost URL, project ID, or other browser token is needed. There is deliberately no default backend: deploy and verify the matching public API route and its CORS configuration before enabling clients.

```typescript
import CardanoWallets, { createStakeAccountLookup } from '@koralabs/cardano-wallets';

// Supply the origin of a deployed API instance matching the chosen network.
const lookup = createStakeAccountLookup('https://your-deployed-api.example');
const [rewardAddress] = await CardanoWallets.getRewardAddresses();
await CardanoWallets.verifyStaking({ rewardAddress, lookup }); // mainnet
await CardanoWallets.verifyStaking({ rewardAddress, network: 'preview', lookup }); // or 'preprod'
```

The backend must implement `GET /stake-accounts/{network}/{address}` as documented by `api.handle.me`; alternatively pass a `StakeAccountLookup` function returning the same account object or `null` for an absent account. Never embed a paid provider token. Choose the test network explicitly: preview and preprod addresses cannot be distinguished by their network ID. Mainnet is the default; mismatched address/network combinations reject. An absent or deregistered account rejects with `Not delegated`; a registered account without pool delegation succeeds. Network, rate-limit, and malformed-response errors remain errors rather than being interpreted as absence. Requests through the supplied HTTP adapter share a browser-instance queue and honor exposed rate-limit headers and structured retry hints. A failed response that establishes a wait rejects with the exported `StakeAccountRateLimitError`; `status` is the HTTP status, `retryAfterMs` is the wait measured when the response arrived, and `retryAt` is its deadline as Unix milliseconds (use it to calculate any remaining wait). `verifyStaking` passes this error through. Later calls wait until that deadline; the failed request itself is not retried.

**0.5 migration:** Staking verification checks current registration, not the existence of any historical registration event. A deregistered account now fails; a registered account without a pool still passes. The old implementation accepted any nonempty registration history, including a historical deregistration, if its expected response wrapper was present. Applications requiring pool delegation must implement that separate policy using the scoped lookup result. Remove `BLOCKFROST_URL` and `PUBLIC_BLOCKFROST_PROJECT_ID` configuration used only by this package. The internal Blockfrost helper, including its unused history method, has been removed; it was not exported from the package entry point. Consumers deep-importing that internal helper must migrate separately. The package does not expose a rewards-history API.

## Getting policy assets

```javascript
import CardanoWallets from '@koralabs/cardano-wallets';

const walletKey = 'nami';
await CardanoWallets.connect(walletKey);

const utxos = await CardanoWallets.getUtxos();
const builtUtxos = CardanoWallets.buildUtxos(utxos);

const policyId = "some_policy_id";

const assets = builtUtxos.reduce<{
    name: string;
    hex: string;
    policyId: string;
}[]>((agg, utxo) => {
        const { assets } = utxo;
        for (let i = 0; i < assets.length; i++) {
            const asset = assets[i];
            if (asset.policyId === policyId) {
                agg.push(asset);

            }
        }
        return agg;
    }, []);
```
