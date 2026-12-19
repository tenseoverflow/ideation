export interface Statement { bind(...v: unknown[]): Statement; first<T>(): Promise<T | null>; all(): Promise<{ results: unknown[] }>; run(): Promise<{ meta: { changes: number } }> }
export interface Db { prepare(sql: string): Statement; batch(s: Statement[]): Promise<unknown> }
export type User = { id: string; username: string };
export type Limiter = { limit(o: { key: string }): Promise<{ success: boolean }> };

const COOKIE = "muse_session";
const MAX_AGE = 60 * 60 * 24 * 30;
const USERNAME = /^[a-z0-9_.-]{3,32}$/;
const enc = new TextEncoder();
const b64 = (bytes: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
const sha256 = async (text: string) => b64(await crypto.subtle.digest("SHA-256", enc.encode(text)));
const fail = (error: string, status: number) => Response.json({ error }, { status });

async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100_000 }, key, 256));
}

function sameString(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function cookie(request: Request, value: string, maxAge: number) {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; HttpOnly${secure}; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

function readToken(request: Request) {
  return request.headers.get("Cookie")?.split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || null;
}

async function startSession(request: Request, db: Db, user: User) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" })[c]!);
  await db.batch([
    db.prepare("DELETE FROM auth_sessions WHERE expiresAt<=?").bind(Date.now()),
    db.prepare("INSERT INTO auth_sessions(tokenHash,userId,expiresAt) VALUES (?,?,?)").bind(await sha256(token), user.id, Date.now() + MAX_AGE * 1000),
  ]);
  return Response.json(user, { headers: { "Set-Cookie": cookie(request, token, MAX_AGE) } });
}

export async function currentUser(request: Request, db: Db): Promise<User | null> {
  const token = readToken(request);
  if (!token) return null;
  return db.prepare("SELECT users.id, users.username FROM auth_sessions JOIN users ON users.id = auth_sessions.userId WHERE tokenHash=? AND expiresAt>?").bind(await sha256(token), Date.now()).first<User>();
}

/** Handles /api/auth/* routes. Returns null for other paths. */
export async function handleAuth(request: Request, db: Db, limiter: Limiter, registrationOpen: boolean): Promise<Response | null> {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/auth/")) return null;
  const route = `${request.method} ${path}`;

  if (route === "GET /api/auth/me") {
    const user = await currentUser(request, db);
    return user ? Response.json({ ...user, registrationOpen }) : Response.json({ registrationOpen }, { status: 401 });
  }
  if (route === "POST /api/auth/logout") {
    const token = readToken(request);
    if (token) await db.prepare("DELETE FROM auth_sessions WHERE tokenHash=?").bind(await sha256(token)).run();
    return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(request, "", 0) } });
  }
  if (route !== "POST /api/auth/register" && route !== "POST /api/auth/login") return new Response("Not found", { status: 404 });
  if (!(await limiter.limit({ key: request.headers.get("CF-Connecting-IP") ?? "local" })).success) return fail("Too many attempts. Wait a minute and try again.", 429);

  let username: string, password: string;
  try {
    const raw = await request.text();
    if (raw.length > 4096) throw Error();
    const body = JSON.parse(raw) as { username?: unknown; password?: unknown };
    if (typeof body.username !== "string" || typeof body.password !== "string") throw Error();
    username = body.username.trim().toLowerCase(); password = body.password;
  } catch { return fail("Enter a username and password.", 400); }
  if (password.length > 200) return fail("Password is too long.", 400);

  if (route === "POST /api/auth/register") {
    if (!registrationOpen) return fail("Sign-ups are closed.", 403);
    if (!USERNAME.test(username)) return fail("Username must be 3–32 characters: letters, numbers, . _ or -", 400);
    if (password.length < 8) return fail("Password must be at least 8 characters.", 400);
    const user = { id: crypto.randomUUID(), username };
    const salt = b64(crypto.getRandomValues(new Uint8Array(16)));
    try {
      await db.prepare("INSERT INTO users(id,username,passwordHash,salt) VALUES (?,?,?,?)").bind(user.id, username, await hashPassword(password, salt), salt).run();
    } catch { return fail("That username is taken.", 409); }
    return startSession(request, db, user);
  }

  const row = await db.prepare("SELECT id,username,passwordHash,salt FROM users WHERE username=?").bind(username).first<User & { passwordHash: string; salt: string }>();
  const hash = await hashPassword(password, row?.salt ?? "no-user");
  if (!row || !sameString(hash, row.passwordHash)) return fail("Wrong username or password.", 401);
  return startSession(request, db, { id: row.id, username: row.username });
}
