import axios from 'axios';

export type StakeNetwork = 'mainnet' | 'preview' | 'preprod';
export type StakeAccountLookup = (address: string, network: StakeNetwork) => Promise<unknown>;

export class StakeAccountRateLimitError extends Error {
    readonly retryAfterMs: number;

    constructor(readonly status: number, readonly retryAt: number, receivedAt: number) {
        super(`Stake account lookup held (HTTP ${status}): retry after ${Math.ceil((retryAt - receivedAt) / 1000)}s`);
        this.name = 'StakeAccountRateLimitError';
        this.retryAfterMs = retryAt - receivedAt;
    }
}

let nextRequest = 0;
let queue: Promise<void> = Promise.resolve();

/** Create a lookup for a backend implementing the scoped stake-account contract. */
export function createStakeAccountLookup(origin: string): StakeAccountLookup {
    const url = new URL(origin);
    if (!(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
        throw new Error('Stake backend must be an HTTPS origin (HTTP only on loopback) without credentials or path');
    }
    return (address, network) => {
        const request = queue.then(async () => {
            while (Date.now() < nextRequest) await new Promise<void>((resolve) => setTimeout(resolve, nextRequest - Date.now()));
            const response = await axios.get(`${url.origin}/stake-accounts/${network}/${encodeURIComponent(address)}`, {
                timeout: 35000, validateStatus: () => true, withCredentials: false
            });
            const now = Date.now();
            const retry = response.headers['retry-after'];
            if (retry !== undefined) {
                const n = Number(retry);
                const date = Date.parse(String(retry));
                const deadline = Number.isFinite(n) && n >= 0 ? now + n * 1000 : date;
                if (Number.isFinite(deadline)) nextRequest = Math.max(nextRequest, deadline);
            }
            for (const key of ['x-ratelimit-reset-after', 'ratelimit-reset-after', 'ratelimit-reset']) {
                const raw = response.headers[key];
                const value = Number(raw);
                if (raw !== undefined && raw !== '' && Number.isFinite(value) && value >= 0) {
                    nextRequest = Math.max(nextRequest, value >= 1e9 ? value * 1000 : now + value * 1000);
                }
            }
            if (String(response.headers['x-ratelimit-remaining']) === '0') {
                const reset = Number(response.headers['x-ratelimit-reset']);
                if (Number.isFinite(reset) && reset > 0) nextRequest = Math.max(nextRequest, reset * 1000);
            }
            const bodyDelay = Number(response.data?.retry_after);
            if (Number.isFinite(bodyDelay) && bodyDelay > 0) nextRequest = Math.max(nextRequest, now + bodyDelay * 1000);
            const details = response.data?.error?.details;
            if (Array.isArray(details)) for (const detail of details) {
                if (detail?.['@type'] !== 'type.googleapis.com/google.rpc.RetryInfo') continue;
                const value = detail.retryDelay;
                const delay = typeof value === 'string' && /^\d+(?:\.\d+)?s$/.test(value)
                    ? Number(value.slice(0, -1)) * 1000
                    : value && typeof value === 'object' ? Number(value.seconds ?? 0) * 1000 + Number(value.nanos ?? 0) / 1e6 : NaN;
                if (Number.isFinite(delay) && delay >= 0) nextRequest = Math.max(nextRequest, now + delay);
            }
            if (response.status === 429 && nextRequest <= now) nextRequest = now + 60000;
            if (response.status < 200 || response.status >= 300) {
                if (nextRequest > now) throw new StakeAccountRateLimitError(response.status, nextRequest, now);
                if (response.status === 404 && response.data?.code === 'stake_account_not_found') return null;
                throw new Error(`Stake account lookup failed (HTTP ${response.status})`);
            }
            return response.data;
        });
        queue = request.then(() => undefined, () => undefined);
        return request;
    };
}
