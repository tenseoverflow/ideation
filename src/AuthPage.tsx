import { useEffect, useState } from "react";
import type { User } from "./projects";
import { AppButton } from "./ui";

export function AuthPage({ onAuth }: { onAuth: (user: User) => void }) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const register = mode === "register";
  useEffect(() => { fetch("/api/auth/me").then((r) => r.json() as Promise<{ registrationOpen?: boolean }>).then((b) => setRegistrationOpen(b.registrationOpen !== false)).catch(() => {}); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const r = await fetch(`/api/auth/${mode}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username, password }) });
      const body = await r.json().catch(() => ({})) as User & { error?: string };
      if (!r.ok) throw Error(body.error || "Something went wrong. Try again.");
      onAuth(body);
    } catch (err) { setError(err instanceof Error ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  return (
    <main className="auth-page">
      <form onSubmit={submit}>
        <h2>{register ? "Create your account" : "Log in to Muse"}</h2>
        <label htmlFor="auth-username">Username</label>
        <input id="auth-username" required autoComplete="username" autoCapitalize="none" spellCheck={false} minLength={3} maxLength={32} pattern="[A-Za-z0-9_.\-]+" value={username} onChange={(e) => setUsername(e.target.value)} />
        <label htmlFor="auth-password">Password</label>
        <input id="auth-password" type="password" required minLength={register ? 8 : 1} maxLength={200} autoComplete={register ? "new-password" : "current-password"} value={password} onChange={(e) => setPassword(e.target.value)} />
        {register && <p>Any nickname works, no email needed. Password needs at least 8 characters.</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <div className="modal-actions">
          {(registrationOpen || register) && <AppButton className="text-button" onClick={() => { setMode(register ? "login" : "register"); setError(""); }}>{register ? "I have an account" : "Create an account"}</AppButton>}
          <AppButton className="primary-button" type="submit" disabled={busy}>{register ? "Create account" : "Log in"}</AppButton>
        </div>
      </form>
    </main>
  );
}
