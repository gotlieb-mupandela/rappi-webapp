/**
 * Homepage season block: an offer line and a short row of products with prices,
 * so people see something to buy without five clicks. Edit the codes and words here.
 */
export type HomeSeason = {
  id: "school" | "everyday";
  eyebrow: string;
  title: string;
  body: string;
  cta: { href: string; label: string };
  /** French words for the EU site. */
  fr: { eyebrow: string; title: string; body: string; cta: string };
  codes: string[];
};

const SCHOOL: HomeSeason = {
  id: "school",
  eyebrow: "Back to school",
  title: "Ready for the first day",
  body: "School shoes, sport day boots and bags. Layby on orders from N$500.",
  cta: { href: "/shop/kids", label: "Shop kids" },
  fr: {
    eyebrow: "Rentrée scolaire",
    title: "Prêts pour la rentrée",
    body: "Chaussures d'école, crampons et sacs.",
    cta: "Voir les enfants",
  },
  codes: [
    "WSCHOW2603V",
    "WHARS2601V",
    "JHISPS2603V",
    "TOJW2601TF",
    "400234.700",
    "105113.703",
    "401964.100",
    "A141800D5101",
  ],
};

const EVERYDAY: HomeSeason = {
  id: "everyday",
  eyebrow: "Popular now",
  title: "Our customers' favourites",
  body: "Free pickup at our hub, or delivery anywhere in Namibia. Layby on orders from N$500.",
  cta: { href: "/shop/men", label: "Shop all" },
  fr: {
    eyebrow: "En ce moment",
    title: "Les préférés de nos clients",
    body: "Livraison ou retrait gratuit en boutique.",
    cta: "Tout voir",
  },
  codes: [
    "TOJW2692TF",
    "A141800D5101",
    "104142.100",
    "RR200W2641",
    "105113.703",
    "ACUS2601AG",
    "401707.041",
    "400007.100",
  ],
};

/** Season by Windhoek date: back to school from 27 Dec until 31 Jan, everyday otherwise. */
export function homeSeason(now = new Date()): HomeSeason {
  const local = new Date(now.getTime() + 2 * 3_600_000); // Africa/Windhoek, UTC+2
  const month = local.getUTCMonth(); // 0 = Jan
  const day = local.getUTCDate();
  if ((month === 11 && day > 26) || month === 0) return SCHOOL;
  return EVERYDAY;
}
