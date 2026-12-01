import { afterEach, describe, expect, it, vi } from 'vitest';
import { GitHubClient, RETRY_DELAYS_MS, SyncError } from './github';

const cfg = { repo: 'me/qbank-data', branch: 'main', token: 't' };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('GitHubClient server errors', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('retries a 500 and carries on when GitHub recovers', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status: 500 })).mockResolvedValueOnce(json({ sha: 'abc' }, 201));
    vi.stubGlobal('fetch', fetch);
    const p = new GitHubClient(cfg).createBlob('hello');
    await vi.runAllTimersAsync();
    expect(await p).toBe('abc');
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('gives up with a readable error after repeated 5xx', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => new Response('', { status: 502 }));
    vi.stubGlobal('fetch', fetch);
    const p = new GitHubClient(cfg).getHead().catch((e) => e);
    await vi.runAllTimersAsync();
    const err = await p;
    expect(err).toBeInstanceOf(SyncError);
    expect(err.kind).toBe('server');
    expect(err.message).toMatch(/error 502/);
    expect(fetch).toHaveBeenCalledTimes(RETRY_DELAYS_MS.length + 1);
  });
});
