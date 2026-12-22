import { useAuth } from './auth';

/** The match our simulator keeps live. */
export const DEMO_MATCH = 'demo';

/** Every failed request becomes one of these. status 0 = the server could not be reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** The slowest thing the server does is an AI answer (about 12 s at worst). After this we stop waiting and say so. */
const TIMEOUT_MS = 20_000;

export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const token = useAuth.getState().session?.token;
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      method,
      headers: {
        ...(body !== undefined && { 'content-type': 'application/json' }),
        ...(token && { authorization: `Bearer ${token}` }),
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'TimeoutError') {
      throw new ApiError(0, 'TIMEOUT', 'The server is taking too long. Try again.');
    }
    throw new ApiError(0, 'OFFLINE', 'No connection to the server. Check your internet and try again.');
  }
  const data = (await res.json().catch(() => null)) as { error?: { code: string; message: string; details?: unknown } } | null;
  if (res.ok) return data as T;
  // The token expired or the account is gone. (A wrong password is also a 401, but then there is no token.)
  if (res.status === 401 && token) useAuth.getState().signOut();
  throw new ApiError(res.status, data?.error?.code ?? 'UNKNOWN', data?.error?.message ?? 'Something went wrong. Try again.', data?.error?.details);
}
