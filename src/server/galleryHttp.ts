export function json(
  data: unknown,
  status = 200,
  headers: HeadersInit = {},
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      ...headers,
    },
  });
}

export function notConfiguredResponse(missing: string[]): Response {
  return json(
    {
      ok: false,
      configured: false,
      error: `Gallery posting is not set up yet. Add ${missing.join(" and ")} in Vercel, then redeploy.`,
      missing,
    },
    503,
  );
}
