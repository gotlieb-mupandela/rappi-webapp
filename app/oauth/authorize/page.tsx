import { AuthorizeCard } from "@/components/oauth/authorize-card";
import { normalizeScopes, resolveOAuthClient } from "@/lib/mcp/oauth";
import { resolveAiClientBrand } from "@/lib/mcp/oauth-clients";
import { createClient } from "@/lib/supabase/server";

export const metadata = {
  title: "Connect AI · RAPPI Sports Hub",
  robots: { index: false, follow: false },
};
export const dynamic = "force-dynamic";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function pick(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return Array.isArray(v) ? String(v[0] ?? "").trim() : String(v ?? "").trim();
}

export default async function OAuthAuthorizePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const sp = await searchParams;
  const preview = pick(sp, "preview");
  const clientId = pick(sp, "client_id");
  const redirectUri = pick(sp, "redirect_uri");
  const state = pick(sp, "state");
  const codeChallenge = pick(sp, "code_challenge");
  const codeChallengeMethod = pick(sp, "code_challenge_method") || "S256";
  const rawScope = pick(sp, "scope");
  const resource = pick(sp, "resource");

  const session = await createClient();
  const {
    data: { user },
  } = await session.auth.getUser();
  let role: "customer" | "admin" = "customer";
  if (user) {
    const { data: isAdmin } = await session.rpc("is_admin");
    if (isAdmin === true) role = "admin";
  }

  // Admin preview mode: /oauth/authorize?preview=claude|chatgpt|gemini|grok
  if (preview && role === "admin") {
    const brand = resolveAiClientBrand({ hint: preview });
    const scopes = normalizeScopes(rawScope, "admin");
    return (
      <AuthorizeCard
        brand={brand}
        userEmail={user?.email ?? "admin@rappisportshub.com"}
        role="admin"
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
      <div className="flex min-h-dvh items-center justify-center bg-[#f4f8f4] p-6 text-[#0f1510]">
        <div className="w-full max-w-md rounded-3xl border border-black/10 bg-white p-7 shadow-sm">
          <p className="text-xs font-bold uppercase tracking-widest text-[#1b8a42]">RAPPI Connect AI</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight">Invalid authorization request</h1>
          <p className="mt-2 text-sm text-[#58625a]">{resolved.error}</p>
          <p className="mt-4 text-xs text-[#727a73]">
            Start the connection from Claude, ChatGPT, Gemini, Grok, or MCP Inspector using{" "}
            <code className="font-mono text-black">https://www.rappisportshub.com/mcp/oauth</code>.
          </p>
        </div>
      </div>
    );
  }

  const brand = resolveAiClientBrand({
    clientName: resolved.clientName,
    redirectUri,
  });
  const scopes = normalizeScopes(rawScope, role);

  return (
    <AuthorizeCard
      brand={brand}
      userEmail={user?.email ?? null}
      role={role}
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
