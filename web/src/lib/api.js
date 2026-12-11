// The Filmder JSON API. Every call resolves to the parsed body (null for 204 No Content) or
// throws ApiError. Errors from the server are `{ error: <code>, message }`.
// Every request gives up after a time limit (a hung server or Wi-Fi) with the 'network' error:
// GET_TIMEOUT_MS for reads, WRITE_TIMEOUT_MS for a change to one title, and LONG_TIMEOUT_MS for
// the two requests that can legitimately take minutes (looking up a pasted list, an import).

/** How long a GET may take, headers and body together. */
export const GET_TIMEOUT_MS = 15000;
/** How long a change to one title (add, edit, delete, restore, rematch) may take. */
export const WRITE_TIMEOUT_MS = 30000;
/** How long looking up a pasted list or importing a backup may take. */
export const LONG_TIMEOUT_MS = 5 * 60 * 1000;
/** Requests that get LONG_TIMEOUT_MS. */
const LONG_PATHS = new Set(['/api/tmdb/resolve', '/api/import']);

export class ApiError extends Error {
  /**
   * @param {number} status  HTTP status; 0 when the request itself failed
   * @param {string} code    the server's error code ('not_found', 'duplicate', 'invalid',
   *                         'tmdb_unavailable', …), 'network' when the server could not be reached
   *                         (also a non-JSON 502–504 from a proxy in between),
   *                         'bad_response' when the answer was not the expected JSON
   * @param {string} message
   * @param {any} [data]     the whole error body, e.g. `data.item` for 'duplicate'
   */
  constructor(status, code, message, data = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

/**
 * An API client. The app uses `api` below; tests pass their own `fetch` and limits.
 * @param {{ fetch?: typeof fetch, getTimeoutMs?: number, writeTimeoutMs?: number, longTimeoutMs?: number }} [options]
 */
export function createApi({
  fetch: fetchFn = (...args) => globalThis.fetch(...args),
  getTimeoutMs = GET_TIMEOUT_MS,
  writeTimeoutMs = WRITE_TIMEOUT_MS,
  longTimeoutMs = LONG_TIMEOUT_MS,
} = {}) {
  async function request(method, path, body) {
    const init = { method, headers: { Accept: 'application/json' } };
    if (body !== undefined) {
      init.headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }
    const controller = new AbortController();
    init.signal = controller.signal;
    const limit = method === 'GET' ? getTimeoutMs : LONG_PATHS.has(path) ? longTimeoutMs : writeTimeoutMs;
    const timer = setTimeout(() => controller.abort(), limit);
    const timedOut = () => new ApiError(0, 'network', `No answer within ${limit / 1000} s`);

    try {
      let res;
      try {
        res = await fetchFn(path, init);
      } catch (err) {
        if (controller.signal.aborted) throw timedOut();
        throw new ApiError(0, 'network', err?.message || 'Network request failed');
      }
      if (res.status === 204) return null;

      let data;
      try {
        data = await res.json();
      } catch {
        if (controller.signal.aborted) throw timedOut();
        // The server always answers JSON; a bare 502–504 comes from a proxy that could not reach it.
        const unreachable = res.status >= 502 && res.status <= 504;
        throw new ApiError(res.status, unreachable ? 'network' : 'bad_response', `Unexpected response (HTTP ${res.status})`);
      }
      if (!res.ok) {
        const code = typeof data?.error === 'string' ? data.error : 'bad_response';
        throw new ApiError(res.status, code, data?.message || `HTTP ${res.status}`, data);
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    /** @param {string} path */
    get: (path) => request('GET', path),
    /** @param {string} path @param {any} body */
    post: (path, body) => request('POST', path, body ?? {}),
    /** @param {string} path @param {any} body */
    patch: (path, body) => request('PATCH', path, body ?? {}),
    /** @param {string} path */
    del: (path) => request('DELETE', path),
  };
}

export const api = createApi();
