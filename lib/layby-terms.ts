import { LAYBY } from "@/lib/layby";

/**
 * The Layby Agreement terms. One source for /layby-terms, the signing step at
 * checkout and the agreement PDF. Must stay consistent with Terms clause 7
 * (app/terms/terms.ts). Change LAYBY_TERMS_VERSION whenever the wording changes:
 * each signature records the version the customer signed.
 */
export const LAYBY_TERMS_VERSION = "1 December 2026";
export const LAYBY_TERMS_PATH = "/layby-terms";

export type LaybyTermsSection = { number: number; title: string; items: string[] };

const pct = (rate: number) => `${Math.round(rate * 100)}%`;

export const LAYBY_TERMS_INTRO = [
  "This Layby Agreement is between RAPPI Investments CC (Reg. No. CC/2025/02866), trading as RAPPI Sports Hub (\"the Company\", \"we\"), and the person who opens the layby (\"the Customer\", \"you\").",
  "It applies to every layby opened online at www.rappisportshub.com and, where a layby is opened in store, to the extent it does not conflict with the signed in-store layby document. It forms part of, and is read with, the Company's Standard Terms and Conditions of Trade (clause 7, Layby) and its Returns, Exchanges and Refunds Policy.",
  "Please read it carefully. By signing it electronically at checkout and paying the deposit, you agree to be bound by it.",
];

export const LAYBY_TERMS: LaybyTermsSection[] = [
  {
    number: 1,
    title: "What a layby is",
    items: [
      "A layby lets you reserve Goods by paying a deposit now and the balance over time. The Company keeps the Goods for you and releases them only once you have paid in full.",
      "A layby is not credit. No interest is charged, and the Goods are not handed over or sent before the full price has been paid.",
    ],
  },
  {
    number: 2,
    title: "Who can open a layby online",
    items: [
      `Online layby is available on orders of N$${LAYBY.MIN_ORDER} or more of Goods, paid in Namibian dollars. You must have an account on www.rappisportshub.com and be at least 18 years old, or have the consent of a parent or guardian.`,
      "Goods that are part of a promotion while it runs (for example Black Friday deals, free gifts or multi-buy offers) cannot be bought on layby. Discount codes and coupons do not apply to layby.",
      "The Company may decline to open a layby without giving reasons. If a deposit has already been paid for a layby that is declined, it is refunded in full.",
    ],
  },
  {
    number: 3,
    title: "Price and deposit",
    items: [
      `You pay a deposit of ${pct(LAYBY.DEPOSIT_RATE)} of the order total, including VAT and any delivery charge, by card when you open the layby. The layby is opened only once the deposit payment has been approved.`,
      `The total price is fixed on the day the layby is opened for the full layby period of ${LAYBY.TERM_MONTHS} months. It does not go up if our prices rise, and it does not go down if the Goods later go on sale or a promotion starts.`,
    ],
  },
  {
    number: 4,
    title: "Paying the balance",
    items: [
      `You must pay the balance in full within ${LAYBY.TERM_MONTHS} months of the date the layby is opened (the "final date"). The final date is shown in your layby plan, your agreement and in My account.`,
      `You may pay any amount of at least N$${LAYBY.MIN_PAYMENT}, or the balance if it is less, at any time: online by card from My account, or in store. The suggested plan is ${LAYBY.TERM_MONTHS} equal monthly payments, but you may pay faster.`,
      `We send reminders by email about ${LAYBY.REMIND_DAYS} days before each monthly date and before the final date. Reminders are a courtesy: you remain responsible for paying on time even if a reminder does not reach you.`,
      "Card payments can take up to 3 business days to reach our bank. A payment counts from the date it is approved; the final payment must have cleared before the Goods are released.",
    ],
  },
  {
    number: 5,
    title: "Your Goods while on layby",
    items: [
      "The Goods listed in your agreement are taken out of stock and kept for you. They remain the property of the Company until the layby is paid in full.",
      "The Company bears the risk of loss or damage while it holds the Goods. If the Goods are lost, damaged or can no longer be supplied, the Company will offer you equivalent Goods of the same or higher value at no extra cost or, at your choice, refund everything you have paid, with no fee.",
      "Sizes, colours and items cannot be changed once the layby is open. To change, cancel the layby (clause 7) and open a new one.",
    ],
  },
  {
    number: 6,
    title: "When the layby is paid",
    items: [
      "Once the full price has been paid and the last payment has cleared, the order becomes a normal paid order. We then pack it and send it, or make it available for collection at the Hub, as chosen at checkout. Any delivery or collection period runs from that date.",
      "Ownership and risk pass to you on delivery or collection. The Returns Policy applies from that date as it does to any other order, together with your right under section 35 of the Electronic Transactions Act, 2019 to cancel within 7 days of receiving the Goods.",
    ],
  },
  {
    number: 7,
    title: "Cancelling the layby",
    items: [
      "You may cancel the layby at any time before it is paid in full by contacting us by email or WhatsApp, or in store.",
      `If you cancel within ${LAYBY.FREE_CANCEL_DAYS} days of the day the layby is opened, you do not need to give a reason and the Company refunds everything you have paid, with no fee.`,
      `The Company may cancel the layby if you do not make any payment for ${LAYBY.TERM_MONTHS} consecutive months, or if the balance is not paid by the final date. Before doing so, the Company sends you a written notice by email and gives you 7 days to pay the balance or contact us.`,
      `If you cancel more than ${LAYBY.FREE_CANCEL_DAYS} days after the layby is opened, or the Company cancels it under clause 7.3, the Goods are returned to stock and the Company refunds what you have paid less an administration fee of ${pct(LAYBY.FEE_RATE)} of the total price. The fee never exceeds the amount you have paid, so you never owe the Company money on a cancelled layby.`,
      "No fee is charged if the Company cancels for any reason other than your non-payment under clause 7.3, including under clause 2 or 5.",
      "Refunds are paid by the method you used to pay (card refunds go back to the same card) as soon as possible and no later than 30 days after cancellation. We aim to pay them within 10 business days.",
    ],
  },
  {
    number: 8,
    title: "Electronic signature and records",
    items: [
      "You sign this agreement electronically at checkout by typing your full name, drawing your signature and confirming that you agree. You agree that your electronic signature has the same legal effect as a handwritten signature, as recognised by section 17 of the Electronic Transactions Act, 2019 (Act No. 4 of 2019) of Namibia.",
      "To prove the agreement, the Company keeps a record of your typed name, your drawn signature, your account email, the date and time, your IP address, your browser and the version of these terms you signed. This record is kept with your order and handled under our Privacy Policy.",
      "A copy of the signed agreement is emailed to you as a PDF when your deposit is approved. You can download an up-to-date statement at any time from My account.",
    ],
  },
  {
    number: 9,
    title: "General",
    items: [
      "If anything in this agreement conflicts with the Standard Terms and Conditions of Trade, this agreement prevails for laybys. Nothing in it limits any right you have under Namibian law that cannot be excluded, including your rights under the Electronic Transactions Act, 2019.",
      "This agreement is governed by the laws of the Republic of Namibia.",
      "Questions or complaints: email the Company at the address on our website, WhatsApp us, or visit the Hub at Erf 1203, Unit 2, De Waterkant, Mandume Ndemafayo Circle, Meersig, Walvis Bay.",
    ],
  },
];

/** Plain text of the whole agreement, e.g. for the signing dialog. */
export function laybyTermsPlainText() {
  return [
    ...LAYBY_TERMS_INTRO,
    ...LAYBY_TERMS.flatMap((s) => [`${s.number}. ${s.title}`, ...s.items.map((t, i) => `${s.number}.${i + 1} ${t}`)]),
  ].join("\n\n");
}
