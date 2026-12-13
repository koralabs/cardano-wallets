import axios from 'axios';
import { createStakeAccountLookup, StakeAccountRateLimitError } from './index';

// Former Blockfrost history/registration tests covered provider paths and credential headers.
// The removed internal history helper had no public export; the replacement must target only
// the scoped account route without project credentials and preserve provider failures.
describe('scoped stake backend', () => {
    const get = jest.spyOn(axios, 'get');
    afterEach(() => get.mockReset());

    // Invariant: only the requested address/network is sent and the scoped body is returned.
    // Failure: wrong endpoint or leaking a project key; changing the path or adding a header fails.
    it('requests the scoped account without a provider key', async () => {
        get.mockResolvedValueOnce({ status: 200, headers: {}, data: { status: 'registered' } });
        const lookup = createStakeAccountLookup('https://example.com');
        await expect(lookup('stake1example', 'preview')).resolves.toEqual({ status: 'registered' });
        expect(get.mock.calls[0][0]).toBe('https://example.com/stake-accounts/preview/stake1example');
        expect(get.mock.calls[0][1]?.headers).toBeUndefined();
    });

    // Invariant: preserve the longest provider wait as typed metadata, without marking absence or retrying the failed request.
    // Without typed propagation (or if Retry-After overrides the longer body hint), the deadline assertion fails.
    it('exposes the provider hold and its absolute deadline', async () => {
        const started = Date.now() - 20000;
        const clock = jest.spyOn(Date, 'now').mockReturnValue(started);
        try {
            get.mockResolvedValueOnce({ status: 503, headers: { 'retry-after': '7' }, data: { retry_after: 8.25 } });
            const error = await createStakeAccountLookup('https://example.com')('stake1example', 'preview').catch((e: unknown) => e);
            expect(error).toBeInstanceOf(StakeAccountRateLimitError);
            expect(error).toMatchObject({ status: 503, retryAfterMs: 8250, retryAt: started + 8250 });
            expect(get).toHaveBeenCalledTimes(1);
        } finally { clock.mockRestore(); }
    });

    // Invariant: a transport failure remains a failure, not an absent account.
    // Failure: swallowing ECONNRESET; returning null instead makes this assertion fail.
    it('propagates transport failure', async () => {
        get.mockRejectedValueOnce(new Error('ECONNRESET'));
        await expect(createStakeAccountLookup('https://example.com')('stake1example', 'preprod')).rejects.toThrow('ECONNRESET');
    });
});
