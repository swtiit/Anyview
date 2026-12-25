// A small MCP server (Model Context Protocol) at /mcp, so an AI agent holding an API key can publish pages by itself.
// No sessions and no streams: every POST carries one message and gets one JSON answer. Speaks the 2026-07-28 protocol,
// where each request describes itself, and the three before it, which open with `initialize`.
import { securityHeaders } from "../../shared/lib.js";
import { t } from "../../shared/lang.js";

const MODERN = "2026-07-28", LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"], VERSIONS = [MODERN, ...LEGACY];
const META = "io.modelcontextprotocol/";
const SERVER = { name: "anyview", title: "Anyview", version: "1.0.0" };
const GUIDE = "Publishes HTML pages and returns a link anyone can open, no account needed. To change a page that is already published, call get_page, edit its HTML, then publish_page with the same id: the link stays the same.";
const READ_MAX = 400_000; // characters; a longer page would only flood the agent's context

const listed = () => TOOLS.map((x) => ({ ...x, title: t(...x.title) }));
const TOOLS = [
  {
    name: "publish_page",
    title: ["Đăng trang", "Publish page"],
    description: "Publish an HTML page and get its public link. Pass one complete HTML document with styles, scripts and images inline or loaded from full https:// addresses; relative paths don't work. The page runs in a sandbox: no cookies, and localStorage is emptied on reload. Pass `id` to replace the file behind an existing link instead; the previous file is kept in the page's history.",
    inputSchema: {
      type: "object",
      properties: {
        html: { type: "string", description: "The whole HTML document, not a path to it." },
        name: { type: "string", maxLength: 120, description: "Title in the person's list of pages. Defaults to the document's <title>. Only used for a new page." },
        id: { type: "string", description: "Id of one of the person's pages, to replace its file." },
      },
      required: ["html"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  },
  {
    name: "list_pages",
    title: ["Danh sách trang", "List pages"],
    description: "List the person's published pages, newest first, with their ids, links and view counts.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
  {
    name: "get_page",
    title: ["Đọc trang", "Read page"],
    description: "Read one of the person's pages: its details and its current HTML.",
    inputSchema: { type: "object", properties: { id: { type: "string", description: "Id of the page, the last part of its link." } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  },
];

const reply = (body, status = 200, headers = {}) =>
  new Response(body && JSON.stringify(body), { status, headers: { ...(body && { "content-type": "application/json; charset=utf-8" }), "cache-control": "no-store", ...securityHeaders, ...headers } });
const done = (id, result) => ({ jsonrpc: "2.0", id, result });
const error = (id, code, message, data) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data && { data }) } });

// `who` finds the person behind the key; `tools` are the app's own functions, with all its checks and limits.
export async function mcp(req, url, who, tools) {
  if (req.method !== "POST") return reply({ error: t("Địa chỉ này chỉ nhận POST của giao thức MCP.", "This address only takes POST requests of the MCP protocol.") }, 405, { allow: "POST" });
  const origin = req.headers.get("origin"); // agents don't send one; a web page that does is up to something
  if (origin !== null && origin !== url.origin) return reply({ error: t("Origin không được phép.", "This origin isn't allowed.") }, 403);
  // Never the cookie, or any page on a sibling address could publish as whoever is signed in.
  const user = req.headers.has("authorization") ? await who() : null;
  if (!user?.viaKey) return reply({ error: t(`Thiếu khoá API, hoặc khoá không đúng. Tạo khoá ở ${url.origin}/ket-noi`, `The API key is missing or wrong. Create one at ${url.origin}/ket-noi`) }, 401, { "www-authenticate": "Bearer" });
  if (user.banned_at) return reply({ error: t("Tài khoản đã bị khoá.", "This account is suspended.") }, 403);

  let msg;
  try { msg = await req.json(); } catch (e) {
    return e.status === 413 ? reply({ error: t("Yêu cầu vượt giới hạn 3 MB.", "The request is over the 3 MB limit.") }, 413) : reply(error(null, -32700, "Parse error"), 400);
  }
  const head = req.headers.get("mcp-protocol-version");
  if (Array.isArray(msg) && msg.length && msg.length <= 20 && (head === null || head === "2025-03-26")) { // the only version with batches
    const out = [];
    for (const m of msg) { const r = await legacy(m, user, tools); if (r) out.push(r); }
    return out.length ? reply(out) : reply(null, 202);
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg)) return reply(error(null, -32600, "Invalid request"), 400);

  const asked = msg.params?._meta?.[`${META}protocolVersion`];
  if (asked !== undefined || head === MODERN || msg.method === "server/discover") return modern(req, msg, asked, head, user, tools);
  if (head !== null && !LEGACY.includes(head)) return reply(error(msg.id, -32022, "Unsupported protocol version", { supported: VERSIONS, requested: head }), 400);
  const r = await legacy(msg, user, tools);
  return r ? reply(r, r.error?.code === -32600 ? 400 : 200) : reply(null, 202);
}

async function modern(req, msg, asked, head, user, tools) {
  const { id, method, params } = msg;
  const bad = (code, message, data) => reply(error(id, code, message, data), 400);
  if (typeof method !== "string") return bad(-32600, "Invalid request");
  // The headers repeat what the message says, for proxies to look at. If the two disagree, someone is being misled.
  if (asked === undefined) return bad(-32602, `Missing _meta["${META}protocolVersion"]`);
  if (head !== asked) return bad(-32020, "Header mismatch: MCP-Protocol-Version does not match the message");
  if (asked !== MODERN) return bad(-32022, "Unsupported protocol version", { supported: VERSIONS, requested: asked });
  if (req.headers.get("mcp-method") !== method) return bad(-32020, "Header mismatch: Mcp-Method does not match the message");
  if (method === "tools/call" && plainHeader(req.headers.get("mcp-name")) !== params.name) return bad(-32020, "Header mismatch: Mcp-Name does not match the message");
  if (id === undefined) return reply(null, 202);
  const caps = params._meta[`${META}clientCapabilities`];
  if (!caps || typeof caps !== "object") return bad(-32602, `Missing _meta["${META}clientCapabilities"]`);

  const complete = (result) => reply(done(id, { resultType: "complete", ...result }));
  if (method === "server/discover") {
    return complete({ supportedVersions: VERSIONS, capabilities: { tools: {} }, instructions: GUIDE, ttlMs: 3600_000, cacheScope: "public", _meta: { [`${META}serverInfo`]: SERVER } });
  }
  if (method === "tools/list") return complete({ tools: listed(), ttlMs: 3600_000, cacheScope: "private" });
  if (method === "tools/call") {
    const out = await run(params, user, tools);
    return out ? complete(out) : bad(-32602, `Unknown tool: ${params.name}`);
  }
  return reply(error(id, -32601, "Method not found"), 404);
}
// Values a header can't carry come as =?base64?…?=
function plainHeader(v) {
  const coded = /^=\?base64\?(.*)\?=$/.exec(v || "")?.[1];
  if (coded === undefined) return v;
  try { return new TextDecoder().decode(Uint8Array.from(atob(coded), (c) => c.charCodeAt(0))); } catch { return null; }
}

// Returns the answer, or null for a message that doesn't get one.
async function legacy(msg, user, tools) {
  const { id, method, params } = msg || {};
  if (typeof method !== "string") return msg && ("result" in msg || "error" in msg) ? null : error(id, -32600, "Invalid request");
  if (id === undefined) return null;
  if (method === "initialize") {
    const protocolVersion = LEGACY.includes(params?.protocolVersion) ? params.protocolVersion : LEGACY[0];
    return done(id, { protocolVersion, capabilities: { tools: {} }, serverInfo: SERVER, instructions: GUIDE });
  }
  if (method === "ping") return done(id, {});
  if (method === "tools/list") return done(id, { tools: listed() });
  if (method === "tools/call") {
    const out = await run(params, user, tools);
    return out ? done(id, out) : error(id, -32602, `Unknown tool: ${params?.name}`);
  }
  return error(id, -32601, "Method not found");
}

/* ---------- the tools ---------- */
const say = (...parts) => ({ content: parts.map((p) => ({ type: "text", text: typeof p === "string" ? p : JSON.stringify(p) })) });
const wrong = (text) => ({ ...say(text), isError: true }); // the model sees this and can correct itself
const when = (ms) => (ms ? new Date(ms).toISOString() : null);
const brief = (p) => ({
  id: p.id, name: p.name, url: p.url, bytes: p.size, version: p.version, views: p.views, createdAt: when(p.createdAt), updatedAt: when(p.updatedAt),
  ...(p.hasPass && { password: true }), ...(p.expiresAt && { expiresAt: when(p.expiresAt) }), ...(p.hidden && { takenDown: true }),
});

async function run(params, user, tools) {
  const args = params?.arguments ?? {};
  if (!TOOLS.some((x) => x.name === params?.name)) return null;
  if (!(await tools.allow(user))) return wrong("Too many calls. Wait a few minutes.");
  if (params.name === "list_pages") return say((await tools.list(user)).map(brief));
  if (args.id !== undefined && typeof args.id !== "string") return wrong("`id` must be a string.");
  if (params.name === "get_page") {
    const found = args.id && await tools.read(user, args.id);
    if (!found) return wrong("No page with this id belongs to this person.");
    const html = await found.html();
    return say(brief(found.page), html === null ? "(the file could not be read)" : html.length <= READ_MAX ? html : `(the page is ${html.length} characters long, too long to show here)`);
  }
  if (typeof args.html !== "string" || !/<[a-z!]/i.test(args.html)) return wrong("`html` must be the HTML document itself. It has no tags in it.");
  if (args.name !== undefined && typeof args.name !== "string") return wrong("`name` must be a string.");
  const res = await tools.publish(user, args), out = await res.json();
  return res.ok ? say(brief(out.page)) : wrong(out.error);
}
