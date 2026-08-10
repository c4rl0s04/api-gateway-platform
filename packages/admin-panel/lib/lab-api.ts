export class LabApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'LabApiError';
  }
}

async function labRequest(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const response = await fetch(`/api/lab/${path.replace(/^\/+/, '')}`, {
    ...init,
    headers: {
      ...(init?.body instanceof FormData ? {} : { 'content-type': 'application/json' }),
      ...init?.headers,
    },
    cache: 'no-store',
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({})) as {
      error?: string;
      message?: string;
    };
    throw new LabApiError(
      error.message ?? `Lab request failed with status ${response.status}`,
      response.status,
      error.error,
    );
  }
  return response;
}

export async function labFetch<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await labRequest(path, init);
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function labText(
  path: string,
  init?: RequestInit,
): Promise<{ content: string; contentType: string }> {
  const response = await labRequest(path, init);
  return {
    content: await response.text(),
    contentType: response.headers.get('content-type') ?? 'text/plain',
  };
}
