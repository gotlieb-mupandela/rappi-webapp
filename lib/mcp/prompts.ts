import type { McpPromptDefinition, McpPromptDescriptor, McpScope } from "./types";

export const MCP_PROMPTS: McpPromptDefinition[] = [
  {
    name: "find-kit",
    title: "Find sports kit by budget",
    description: "Search RAPPI Sports Hub for matching gear by sport, audience, size, and budget in NAD.",
    scope: "public",
    arguments: [
      { name: "sport", description: "Sport or item type (e.g. football boots, running shirt, cap).", required: true },
      { name: "audience", description: "Optional: men, women, or kids." },
      { name: "size", description: "Optional size (e.g. M, L, 42)." },
      { name: "budget_nad", description: "Optional max budget in Namibian dollars (N$)." },
    ],
    render(args) {
      const parts = [
        `Help me shop at RAPPI Sports Hub for: ${args.sport || "sports gear"}.`,
        args.audience ? `Audience: ${args.audience}.` : "",
        args.size ? `Size: ${args.size}.` : "",
        args.budget_nad ? `Budget: up to N$${args.budget_nad}.` : "",
        "Use `search_products` first, verify live stock with `check_stock` on the best 3–5 matches, and summarize prices in N$, available sizes, and direct product links.",
      ].filter(Boolean);
      return {
        description: "Shop recommendation prompt using RAPPI live catalogue tools.",
        messages: [{ role: "user", content: { type: "text", text: parts.join(" ") } }],
      };
    },
  },
  {
    name: "teamwear-brief",
    title: "Prepare a teamwear quote",
    description: "Guide a school, club, or team through selecting kits and submitting a RAPPI teamwear quote.",
    scope: "public",
    arguments: [
      { name: "organisation", description: "School, club, or company name.", required: true },
      { name: "sport", description: "Sport (e.g. Football, Netball, Rugby)." },
      { name: "players", description: "Number of players / kits needed." },
    ],
    render(args) {
      const org = args.organisation || "our team";
      const sport = args.sport ? ` (${args.sport})` : "";
      const players = args.players ? ` for ${args.players} players` : "";
      return {
        description: "Teamwear sourcing and quote submission workflow.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `We need teamwear from RAPPI Sports Hub for ${org}${sport}${players}. Search the catalogue for suitable match shirts, shorts, socks, and kit bags, show a shortlist with prices in N$, and then ask me for my contact email, phone/WhatsApp, sizes, and target date before calling request_teamwear_quote.`,
            },
          },
        ],
      };
    },
  },
  {
    name: "size-and-stock-check",
    title: "Check stock & checkout quote",
    description: "Verify real-time size availability for SKUs and calculate a full checkout + layby quote.",
    scope: "public",
    arguments: [
      { name: "codes", description: "Comma-separated SKU codes.", required: true },
      { name: "shipping", description: "standard, express, or pickup (default standard)." },
      { name: "country", description: "Country for VAT (default Namibia)." },
    ],
    render(args) {
      return {
        description: "Live stock check followed by checkout and layby calculation.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Check live per-size stock for SKUs [${args.codes || ""}] using check_stock, then calculate a full quote (shipping: ${args.shipping || "standard"}, country: ${args.country || "Namibia"}) using get_checkout_quote, including the 3-month layby breakdown.`,
            },
          },
        ],
      };
    },
  },
  {
    name: "daily-ops-briefing",
    title: "Daily RAPPI Ops Briefing (Admin)",
    description: "Executive daily snapshot of website sales, low-stock items, and Odoo activity (requires admin auth).",
    scope: "admin",
    arguments: [
      { name: "since", description: "Optional start date YYYY-MM-DD for sales summary." },
      { name: "staff_name", description: "Optional Odoo staff name to include their agenda." },
    ],
    render(args) {
      const since = args.since ? ` starting from ${args.since}` : "";
      const agenda = args.staff_name
        ? ` Also pull ${args.staff_name}'s Odoo agenda with admin_odoo_person_agenda.`
        : "";
      return {
        description: "Admin operations briefing across Supabase and Odoo.",
        messages: [
          {
            role: "user",
            content: {
              type: "text",
              text: `Run a RAPPI Sports Hub operations briefing: call admin_sales_summary${since} and admin_low_stock (max_stock=5, limit=15).${agenda} Present revenue in N$, order counts by status, top products, and urgent restock SKUs concisely.`,
            },
          },
        ],
      };
    },
  },
];

export function listPromptsForScope(scope: McpScope): McpPromptDescriptor[] {
  return MCP_PROMPTS.filter((p) => p.scope === "public" || scope === "admin").map(
    ({ scope: _s, render: _r, ...descriptor }) => descriptor,
  );
}

export function findPrompt(name: string, scope: McpScope): McpPromptDefinition | null {
  const prompt = MCP_PROMPTS.find((p) => p.name === name);
  if (!prompt) return null;
  if (prompt.scope === "admin" && scope !== "admin") return null;
  return prompt;
}
