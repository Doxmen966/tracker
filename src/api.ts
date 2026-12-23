export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** Wird bei abgelaufener Anmeldung aufgerufen. */
let onLoggedOut = () => {};
export const setLoggedOutHandler = (fn: () => void) => {
  onLoggedOut = fn;
};

export async function api<T = unknown>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, 'Keine Verbindung zum Server.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || data === null) {
    if (res.status === 401) onLoggedOut();
    // Ohne JSON antwortet nicht die App, sondern z. B. ein Proxy vor einem gestoppten Container.
    throw new ApiError(data ? res.status : 0, data?.error ?? 'Der Server antwortet nicht richtig.');
  }
  return data as T;
}
