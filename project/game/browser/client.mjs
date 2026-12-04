// Supplied browser client. It sends game JSON with a content-type header to the same origin.
// It imports no server configuration and holds no credentials: those stay in the server-side client.
// P3: the browser has its own deadline, so a server that accepts the request but never replies
// cannot leave the page on "Loading advice..." forever. It is longer than the server's 2 s model
// deadline, so the normal server-side fallback still arrives first.
export const BROWSER_TIMEOUT_MS = 5000;

export async function askForHint(body, { fetchImpl = globalThis.fetch, baseUrl = '', timeoutMs = BROWSER_TIMEOUT_MS } = {}) {
  const response = await fetchImpl(`${baseUrl}/api/hint`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`hint request failed with HTTP ${response.status}`);
  return response.json();
}
