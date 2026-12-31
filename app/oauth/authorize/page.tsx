import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AuthorizeCard } from "@/components/oauth/authorize-card";
import { normalizeScopes, resolveOAuthClient } from "@/lib/mcp/oauth";
import { resolveAiClientBrand } from "@/lib/mcp/oauth-clients";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Connect AI · RAPPI Sports Hub",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

const OAUTH_RETURN_COOKIE = "rappi_oauth_return";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function pick(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return Array.isArray(v) ? String(v[0] ?? "").trim() : String(v ?? "").trim();
}

function safeOAuthQuery(raw: string | undefined): string | null {
  if (!raw) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  if (
    !decoded.startsWith("?") ||
    decoded.length < 2 ||
    decoded.length > 4096 ||
    /[\r\n]/.test(decoded)
  ) {
    return null;
  }
  const params = new URLSearchParams(decoded.slice(1));
  if (!params.get("client_id") || !params.get("redirect_uri")) {
    return null;
  }
  return decoded;
}

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const preview = pick(sp, "preview");
  const resume = pick(sp, "resume");
  const clientId = pick(sp, "client_id");
  const redirectUri = pick(sp, "redirect_uri");
  const state = pick(sp, "state");
  const codeChallenge = pick(sp, "code_challenge");
  const codeChallengeMethod = pick(sp, "code_challenge_method") || "S256";
  const rawScope = pick(sp, "scope");
  const resource = pick(sp, "resource");

  // Restore full OAuth query string after redirect-based Google OAuth fallback.
  if (resume === "1" && !clientId) {
    const cookieStore = await cookies();
    const saved = safeOAuthQuery(cookieStore.get(OAUTH_RETURN_COOKIE)?.value);
    if (saved) {
      redirect(`/oauth/authorize${saved}`);
    }
  }

  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  let canPreview = false;
  if (user && preview) {
    const { data: isAdmin } = await session.rpc("is_admin");
    canPreview = isAdmin === true;
  }

  // Admin preview mode: /oauth/authorize?preview=claude|chatgpt|gemini|grok[&signed_out=1]
  if (preview && canPreview) {
    const brand = resolveAiClientBrand({ hint: preview });
    const scopes = normalizeScopes(rawScope);
    const previewSignedOut = pick(sp, "signed_out") === "1";
    return (
      <AuthorizeCard
        brand={brand}
        userEmail={previewSignedOut ? null : (user?.email ?? "shopper@rappisportshub.com")}
        scopes={scopes}
        previewMode
        oauthParams={{
          client_id: "preview",
          redirect_uri: `https://${brand.returnHost}/callback`,
          state: "preview",
          code_challenge: "",
          code_challenge_method: "S256",
          scope: scopes.join(" "),
          resource,
        }}
      />
    );
  }

  const resolved = resolveOAuthClient(clientId, redirectUri);
  if (!resolved.ok) {
    return (
      <div className="flex min-h-dvh flex-1 items-center justify-center bg-[radial-gradient(circle_at_20%_0%,rgba(88,184,44,0.07),transparent_45%),#f6f7f6] p-6 text-[#121212]">
        <div className="w-full max-w-[400px] rounded-[20px] border border-black/[0.09] bg-white p-8 shadow-[0_12px_32px_-12px_rgba(0,0,0,0.10),0_2px_6px_rgba(0,0,0,0.04)]">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">
            RAPPI Connect AI
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-oswald)] text-2xl font-bold uppercase tracking-tight">
            Invalid authorization request
          </h1>
          <p className="mt-2 text-sm text-[var(--muted)]">{resolved.error}</p>
          <p className="mt-4 text-xs text-[var(--muted-2)]">
            Start the connection from Claude, ChatGPT, Gemini, Grok, or MCP Inspector using{" "}
            <code className="font-mono text-[var(--text)]">
              https://www.rappisportshub.com/mcp
            </code>
            .
          </p>
        </div>
      </div>
    );
  }

  const brand = resolveAiClientBrand({
    clientName: resolved.clientName,
    redirectUri,
  });
  const scopes = normalizeScopes(rawScope);

  return (
    <AuthorizeCard
      brand={brand}
      userEmail={user?.email ?? null}
      scopes={scopes}
      oauthParams={{
        client_id: clientId,
        redirect_uri: redirectUri,
        state,
        code_challenge: codeChallenge,
        code_challenge_method: codeChallengeMethod,
        scope: scopes.join(" "),
        resource,
      }}
    />
  );
}
