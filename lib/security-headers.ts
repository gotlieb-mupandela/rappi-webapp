import {
  CSP_BASELINE,
  CSP_ENFORCED_HEADER,
  contentSecurityPolicy,
  cspHeaderName,
  type ContentSecurityPolicyEnv,
} from "./content-security-policy";

export type SecurityHeader = { key: string; value: string };

/** Env names next.config.ts passes through. Values are not logged. */
export function securityHeaderEnv(env: Record<string, string | undefined> = process.env): ContentSecurityPolicyEnv {
  return {
    supabaseUrl: env.NEXT_PUBLIC_SUPABASE_URL,
    dpoPayUrl: env.DPO_PAY_URL,
    report: env.CSP_REPORT === "true",
  };
}

/**
 * Static headers for every page, set by next.config.ts headers().
 *
 * The Content-Security-Policy is static too (no per-request nonce): a nonce
 * forces every page to render on each visit and disables ISR and CDN caching,
 * so enforce the baseline on every build. CSP_ENFORCE=true additionally
 * enforces the full resource allowlists.
 */
export function securityHeaders(env: Record<string, string | undefined> = process.env): SecurityHeader[] {
  const policyHeader = cspHeaderName(env);
  return [
    { key: policyHeader, value: contentSecurityPolicy(securityHeaderEnv(env)) },
    ...(policyHeader === CSP_ENFORCED_HEADER ? [] : [{ key: CSP_ENFORCED_HEADER, value: CSP_BASELINE }]),
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    // The app does not use the camera, microphone, or geolocation.
    {
      key: "Permissions-Policy",
      value: "camera=(), microphone=(), geolocation=()",
    },
    // includeSubDomains only after every rappisportshub.com subdomain is
    // confirmed https-only. preload is deliberately left out.
    {
      key: "Strict-Transport-Security",
      value: "max-age=31536000",
    },
  ];
}
