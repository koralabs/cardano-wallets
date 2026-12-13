import axios from 'axios';
import { Buffer } from 'buffer';
import { CardanoWallets } from '.';
import { createStakeAccountLookup } from '../lib/stake';
import { loadCardanoWasm } from '../lib/serialize';

const address = async (network: number) => {
    const lib = await loadCardanoWasm();
    return lib.RewardAddress.new(network, lib.StakeCredential.from_keyhash(
        lib.Ed25519KeyHash.from_bytes(Buffer.from('22'.repeat(28), 'hex'))
    )).to_address().to_bech32();
};

describe('staking verification through a scoped backend', () => {
    const get = jest.spyOn(axios, 'get');
    const lookup = createStakeAccountLookup('https://example.com');
    afterEach(() => { get.mockReset(); jest.useRealTimers(); });

    // A registered account succeeds even without pool delegation; requiring a pool breaks the second assertion.
    it('checks registration without requiring pool delegation', async () => {
        const stake = await address(0);
        get.mockResolvedValueOnce({ status: 200, headers: {}, data: { stake_address: stake, status: 'registered', delegated_pool: 'pool1example' } });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, network: 'preview', lookup })).resolves.toBeUndefined();
        expect(get.mock.calls[0][0]).toBe(`https://example.com/stake-accounts/preview/${stake}`);
        expect(get.mock.calls[0][1]?.withCredentials).toBe(false);
        get.mockResolvedValueOnce({ status: 200, headers: {}, data: { stake_address: stake, status: 'registered', delegated_pool: null } });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, network: 'preprod', lookup })).resolves.toBeUndefined();
        get.mockResolvedValueOnce({ status: 404, headers: {}, data: { code: 'stake_account_not_found' } });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, network: 'preprod', lookup })).rejects.toThrow('Not delegated');
        get.mockResolvedValueOnce({ status: 200, headers: {}, data: { stake_address: stake, status: 'not registered', delegated_pool: null } });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, network: 'preprod', lookup })).rejects.toThrow('Not delegated');
    });

    // Provider failures and malformed data must not masquerade as absent stake; swallowing them fails these assertions.
    it('rejects provider failures, malformed responses, and mismatched networks', async () => {
        const stake = await address(1);
        get.mockResolvedValueOnce({ status: 503, headers: {}, data: {} });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, lookup })).rejects.toThrow('HTTP 503');
        get.mockResolvedValueOnce({ status: 404, headers: {}, data: {} });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, lookup })).rejects.toThrow('HTTP 404');
        get.mockResolvedValueOnce({ status: 200, headers: {}, data: { stake_address: stake, status: 'registered' } });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, lookup })).rejects.toThrow('Invalid stake account response');
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, network: 'preview', lookup })).rejects.toThrow('does not match');
        expect(get).toHaveBeenCalledTimes(3);
        expect(() => createStakeAccountLookup('https://example.com/private')).toThrow('origin');
    });

    // A rate-limit response blocks later callers; skipping the shared wait fails the call count.
    it('waits across callers after a rate limit', async () => {
        const stake = await address(1);
        jest.useFakeTimers({ doNotFake: ['performance'] });
        get.mockResolvedValueOnce({ status: 429, headers: { 'retry-after': '65' }, data: {} });
        await expect(CardanoWallets.verifyStaking({ rewardAddress: stake, lookup })).rejects.toThrow('HTTP 429');
        get.mockResolvedValueOnce({ status: 200, headers: {}, data: { stake_address: stake, status: 'registered', delegated_pool: 'pool1example' } });
        const pending = CardanoWallets.verifyStaking({ rewardAddress: stake, lookup });
        await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
        expect(get).toHaveBeenCalledTimes(1);
        jest.advanceTimersByTime(65000);
        await expect(pending).resolves.toBeUndefined();
        expect(get).toHaveBeenCalledTimes(2);
    });
});
