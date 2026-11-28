export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

let unauthorizedHandler: ((message: string) => void) | null = null;

export function registerUnauthorizedHandler(
  handler: ((message: string) => void) | null
): void {
  unauthorizedHandler = handler;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit & { token?: string; skipUnauthorizedRedirect?: boolean } = {}
): Promise<T> {
  const { token, skipUnauthorizedRedirect, headers, ...rest } = options;

  const mergedHeaders = new Headers(headers);
  if (!mergedHeaders.has('Content-Type') && rest.body) {
    mergedHeaders.set('Content-Type', 'application/json');
  }
  mergedHeaders.set('X-Requested-With', 'XMLHttpRequest');
  if (token && token !== '__cookie__') {
    mergedHeaders.set('Authorization', `Bearer ${token}`);
  }

  let response: Response;
  try {
    response = await fetch(url, {
      ...rest,
      credentials: 'include',
      headers: mergedHeaders,
    });
  } catch {
    throw new ApiError(
      'No se pudo conectar con el servidor. Verifica tu conexión e intenta de nuevo.',
      0
    );
  }

  let data: Record<string, unknown> | null = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = (await response.json()) as Record<string, unknown>;
    } catch {
      data = null;
    }
  } else {
    const rawText = await response.text().catch(() => '');
    try {
      data = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : null;
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      (typeof data?.error === 'string' && data.error) ||
      `Error de comunicación (${response.status}).`;

    if (
      response.status === 401 &&
      !skipUnauthorizedRedirect &&
      unauthorizedHandler
    ) {
      unauthorizedHandler(message);
    }

    throw new ApiError(message, response.status);
  }

  return (data ?? {}) as T;
}
