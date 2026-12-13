import type { DpoXmlResult } from "./dpo";

/**
 * Who is allowed to read or update a DPO payment.
 * "user" is the default and the strictest mode: a non-empty user id must own the row.
 * "webhook" is only for the secret-checked DPO webhook route.
 * "dpo-token" is the signed-out return path: a non-empty TransactionToken that
 * verifyToken has just confirmed with DPO. A company reference is never enough.
 */
export type DpoPaymentTrust = "webhook" | "dpo-token" | "user";

export type DpoAccessPayment = {
  user_id: string | null;
  company_ref: string;
  trans_token: string | null;
};

export type DpoTokenVerification = {
  result: string | null;
  companyRef: string | null;
  transToken?: string | null;
};

type PaymentTotal = { amount: number; currency: string };
type VerifiedTotal = Pick<DpoXmlResult, "transactionAmount" | "transactionCurrency">;

export function dpoPaymentTotalMatches(payment: PaymentTotal, verified: VerifiedTotal): boolean {
  const currency = verified.transactionCurrency?.trim() ?? "";
  if (!/^[a-z]{3}$/i.test(currency) || currency.toUpperCase() !== payment.currency.toUpperCase()) return false;

  // The stored amount has two decimal places. Extra digits must all be zero.
  const amount = verified.transactionAmount?.trim() ?? "";
  if (!/^\d+(?:\.\d{1,2}0*)?$/.test(amount)) return false;
  return Number.isFinite(payment.amount) && payment.amount > 0 && Number(amount) === payment.amount;
}

/**
 * verifyToken transaction results. These mean DPO recognized the token.
 * 801-804, 902, and 950 are request failures and do not grant access.
 */
const VERIFIED_DPO_RESULTS = new Set([
  "000",
  "001",
  "002",
  "003",
  "005",
  "007",
  "900",
  "901",
  "903",
  "904",
]);

export function normalizeId(value?: string | null): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function trustForCheckoutCaller(user: { id?: string | null } | null | undefined): DpoPaymentTrust {
  return user ? "user" : "dpo-token";
}

/** Sentinel for the cancel page. Visitors see the localized confirming copy instead. */
export const DPO_CANCEL_CONFIRMING = "status-confirming";

/** DPO answers that clearly mean the transaction was not paid or was cancelled. */
const DPO_MAY_CANCEL = new Set(["900", "901", "903", "904"]);

/**
 * Whether cancel may write status "cancelled".
 * 000 and 001 leave the row unchanged. Only a matching total may show as paid.
 * A missing answer, a thrown verify, or a request-failure code (801-804, 902, 950)
 * leaves a pending row pending. Only a clear not-paid or cancelled code may cancel it.
 * A row that is already paid is never cancelled.
 */
export function dpoCancelOutcome(input: {
  localStatus: string;
  verifyResult?: string | null;
  totalMatches?: boolean;
}): { writeCancelled: boolean; status: string; confirming: boolean } {
  if (input.localStatus === "paid") return { writeCancelled: false, status: "paid", confirming: false };
  const code = input.verifyResult?.trim() ?? "";
  if (input.totalMatches && (code === "000" || code === "001")) {
    return { writeCancelled: false, status: "paid", confirming: false };
  }
  if (input.localStatus !== "pending") {
    return { writeCancelled: false, status: input.localStatus, confirming: false };
  }
  if (DPO_MAY_CANCEL.has(code)) return { writeCancelled: true, status: "cancelled", confirming: false };
  return { writeCancelled: false, status: "pending", confirming: true };
}

/** Row update for a cancel. Null means the pending row is left untouched, including verify_result. */
export function dpoCancelRowUpdate(
  outcome: { writeCancelled: boolean },
  verifyResult?: string | null,
): { status: "cancelled"; verify_result: string } | null {
  if (!outcome.writeCancelled) return null;
  const code = verifyResult?.trim() ?? "";
  if (!DPO_MAY_CANCEL.has(code)) return null;
  return { status: "cancelled", verify_result: code };
}

/**
 * Runs verifyToken for a pending cancel. A throw is an unavailable answer:
 * no cancelled write and no verify_result write.
 */
export async function decideCancelAfterVerify(input: {
  payment: PaymentTotal & { status: string };
  verify: () => Promise<(VerifiedTotal & { result: string | null }) | null>;
}) {
  let verified;
  try {
    verified = await input.verify();
  } catch {
    verified = null;
  }
  const verifyResult = verified?.result ?? null;
  const outcome = dpoCancelOutcome({
    localStatus: input.payment.status,
    verifyResult,
    totalMatches: !!verified && dpoPaymentTotalMatches(input.payment, verified),
  });
  return { verifyResult, outcome, update: dpoCancelRowUpdate(outcome, verifyResult) };
}

/**
 * Applies a pending-only cancel write.
 * A null write means the guard matched 0 rows: re-read and return that row.
 * The re-read path does not write.
 */
export async function commitPendingCancel<T extends { status: string }>(input: {
  update: { status: "cancelled"; verify_result: string };
  writeIfPending: (update: { status: "cancelled"; verify_result: string }) => Promise<T | null>;
  reread: () => Promise<T | null>;
}): Promise<{ payment: T | null; status: string; wrote: boolean }> {
  const updated = await input.writeIfPending(input.update);
  if (updated) return { payment: updated, status: updated.status, wrote: true };
  const current = await input.reread();
  if (!current) return { payment: null, status: "pending", wrote: false };
  return { payment: current, status: current.status, wrote: false };
}

/** Visitor copy for the cancel page. Keys only: no raw errors and no DPO codes. */
export function cancelVisitorMessageKey(input: { status: string; message?: string | null }): string {
  if (input.status === "paid") return "checkout.paymentAlreadyPaid";
  if (input.message === DPO_CANCEL_CONFIRMING || input.status === "pending") {
    return "checkout.paymentStatusConfirming";
  }
  if (input.status === "cancelled") return "checkout.paymentCancelled";
  return "checkout.paymentNotCancelled";
}

export function dpoVerificationGrantsAccess(
  verification: DpoTokenVerification | null | undefined,
  paymentCompanyRef: string,
): boolean {
  const code = verification?.result?.trim() ?? "";
  if (!VERIFIED_DPO_RESULTS.has(code)) return false;
  const echoed = normalizeId(verification?.companyRef);
  if (echoed && echoed !== paymentCompanyRef) return false;
  return true;
}

/** DPO may omit echoes. Any it supplies must identify the stored transaction. */
export function dpoReferencesMatch(payment: DpoAccessPayment, input: DpoAccessInput): boolean {
  const token = normalizeId(input.transToken);
  const ref = normalizeId(input.companyRef);
  return (!token || token === payment.trans_token) && (!ref || ref === payment.company_ref);
}

export type DpoAccessInput = {
  trusted?: DpoPaymentTrust;
  transToken?: string | null;
  companyRef?: string | null;
  userId?: string | null;
};

export async function resolveDpoPaymentAccess<
  TPayment extends DpoAccessPayment,
  TVerification extends DpoTokenVerification,
>(
  input: DpoAccessInput,
  deps: {
    loadPayment: (
      transToken: string | null,
      companyRef: string | null,
      tokenOnly: boolean,
    ) => Promise<TPayment | null>;
    verifyToken: (transToken: string) => Promise<TVerification>;
  },
): Promise<{
  payment: TPayment;
  verification: TVerification | null;
  transToken: string | null;
} | null> {
  const trusted: string = input.trusted ?? "user";
  const transToken = normalizeId(input.transToken);
  const companyRef = normalizeId(input.companyRef);
  const userId = normalizeId(input.userId);

  if (trusted !== "user" && trusted !== "webhook" && trusted !== "dpo-token") return null;
  if (trusted === "user" && !userId) return null;
  const tokenOnly = trusted === "dpo-token";
  if (tokenOnly && !transToken) return null;
  const payment = await deps.loadPayment(transToken, tokenOnly ? null : companyRef, tokenOnly);
  if (!payment || !dpoReferencesMatch(payment, { transToken, companyRef })) return null;
  if (trusted === "user" && payment.user_id !== userId) return null;

  if (tokenOnly && transToken) {
    const verification = await deps.verifyToken(transToken);
    if (!dpoReferencesMatch(payment, verification)) return null;
    if (!dpoVerificationGrantsAccess(verification, payment.company_ref)) return null;
    return { payment, verification, transToken };
  }
  return { payment, verification: null, transToken };
}
