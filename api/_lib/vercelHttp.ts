type NodeLikeRequest = {
  method?: string;
  url?: string;
  headers: Record<string, string | string[] | undefined> | Headers;
  body?: unknown;
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
};

type NodeLikeResponse = {
  statusCode: number;
  setHeader: (name: string, value: string) => void;
  end: (body?: string | Uint8Array) => void;
};

function isWebRequest(value: unknown): value is Request {
  return Boolean(
    value &&
      typeof value === "object" &&
      "headers" in value &&
      typeof (value as Request).headers?.get === "function",
  );
}

async function readNodeBody(req: NodeLikeRequest): Promise<Uint8Array | undefined> {
  if (!req.on || req.method === "GET" || req.method === "HEAD") return undefined;
  if (typeof req.body === "string") return new TextEncoder().encode(req.body);
  if (req.body && typeof req.body === "object" && !(req.body instanceof Uint8Array)) {
    return new TextEncoder().encode(JSON.stringify(req.body));
  }
  if (req.body instanceof Uint8Array) return req.body;

  const chunks: Uint8Array[] = [];
  await new Promise<void>((resolve, reject) => {
    req.on?.("data", (chunk) => {
      chunks.push(typeof chunk === "string" ? new TextEncoder().encode(chunk) : (chunk as Uint8Array));
    });
    req.on?.("end", () => resolve());
    req.on?.("error", (error) => reject(error));
  });
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const body = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

export async function toWebRequest(input: Request | NodeLikeRequest): Promise<Request> {
  if (isWebRequest(input)) return input;

  const headers = new Headers();
  for (const [key, value] of Object.entries(input.headers ?? {})) {
    if (Array.isArray(value)) headers.set(key, value.join(", "));
    else if (typeof value === "string") headers.set(key, value);
  }

  const host = headers.get("host") || "localhost";
  const url = input.url?.startsWith("http")
    ? input.url
    : `https://${host}${input.url || "/"}`;
  const body = await readNodeBody(input);
  return new Request(url, {
    method: input.method || "GET",
    headers,
    body,
  });
}

function isNodeResponse(value: unknown): value is NodeLikeResponse {
  return Boolean(
    value &&
      typeof value === "object" &&
      "setHeader" in value &&
      "end" in value &&
      typeof (value as NodeLikeResponse).setHeader === "function" &&
      typeof (value as NodeLikeResponse).end === "function",
  );
}

export async function sendMaybeNode(
  response: Response,
  res?: unknown,
): Promise<Response | void> {
  if (!isNodeResponse(res)) return response;
  res.statusCode = response.status;
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.end(new Uint8Array(await response.arrayBuffer()));
}
