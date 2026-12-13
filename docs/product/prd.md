# Typed wallet registry key

## Requirement
Expose `WalletKey.Exodus = 'exodus'` through the existing public enum so consumers can configure the existing generic CIP-30 registry connector without an untyped string.

## Preserved behavior
- The caller/browser extension provides `window.cardano[key]`.
- Empty supported-wallet configuration accepts any injected key.
- `addSupportedWallets` explicitly restricts keys when configured.
- Successful connection enables read-only API use and stores provider metadata when no existing stored choice is present, preserving the current connector's storage behavior.
- Missing providers and declined connection fail without saving a new choice.
- Existing enum entries, including BeginNightly, remain available.

## Non-goals and evidence bounds
No provider injection, nonstandard namespace adaptation, certified live Exodus support, vendor CIP-30 conformance, serialization upgrade/downgrade, transaction construction/signing/submission or on-chain acceptance. Browser-boundary fixtures validate the library's registry contract, not a real Exodus installation. The original PR's official provider-reference URL currently reports Package Not Found; that is not evidence that the vendor cannot work, nor a reason to retire the existing unit based on age.

## Stake verification

Consumers can verify a reward account's current stake registration without embedding a paid provider credential. Pool delegation is not required. Mainnet is the default; callers select preview or preprod explicitly. Missing or deregistered accounts are distinct from provider failures. For a provider hold, callers can show when a request may retry without starting another request before the deadline. CIP-30 alone does not provide this chain state.

See the [implementation spec](../spec/spec.md).
