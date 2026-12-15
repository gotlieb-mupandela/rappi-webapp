import type { Metadata } from "next";
import Link from "next/link";
import { Breadcrumbs } from "@/components/breadcrumbs";
import { Button } from "@/components/ui/button";
import { ClearCartOnPaid } from "@/components/clear-cart-on-paid";
import { MetaPurchase } from "@/components/meta-purchase";
import { presentCheckoutFailure } from "@/lib/checkout-payment-error";
import { trustForCheckoutCaller } from "@/lib/dpo-payment-access";
import { fulfillDpoPayment } from "@/lib/dpo-payments";
import { formatPrice } from "@/lib/format";
import { getT } from "@/lib/i18n/server";
import { purchaseContentsFromPayment } from "@/lib/meta/capi";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Payment confirmation",
  robots: { index: false, follow: false },
};

export default async function CheckoutReturnPage({
  searchParams,
}: {
  searchParams: Promise<{
    TransactionToken?: string;
    TransToken?: string;
    TransID?: string;
    CompanyRef?: string;
  }>;
}) {
  const params = await searchParams;
  const transToken = params.TransactionToken || params.TransToken || params.TransID || null;
  const companyRef = params.CompanyRef || null;
  const t = await getT();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let heading = "Payment not verified";
  let body = "Missing transaction token. Return to checkout and try again.";
  let paid = false;
  let ref: string | null = companyRef;
  let orderId: string | null = null;
  let laybyId: string | null = null;
  let laybyKind: "deposit" | "instalment" | null = null;
  let amount: string | null = null;
  let purchaseEventId: string | null = null;
  let purchaseValue = 0;
  let purchaseContents: ReturnType<typeof purchaseContentsFromPayment> = [];

  if (transToken || companyRef) {
    try {
      const result = await fulfillDpoPayment({
        transToken,
        companyRef,
        userId: user?.id,
        // Signed-in shoppers must own the payment. Mobile returns have no
        // app session, so only a DPO TransactionToken verified server-side
        // can open the payment. A company reference alone cannot.
        trusted: trustForCheckoutCaller(user),
      });
      paid = result.ok && result.status === "paid";
      heading = paid ? "Payment approved" : "Payment not complete";
      body = result.message;
      ref = result.payment?.company_ref ?? companyRef;
      orderId = result.orderId;
      laybyId = result.laybyId ?? null;
      if (laybyId) {
        const info = (result.payment?.payload as { layby?: { kind?: string } } | null)?.layby;
        laybyKind = info?.kind === "instalment" ? "instalment" : "deposit";
        if (paid) {
          heading = laybyKind === "deposit" ? t("layby.returnTitle") : t("layby.returnPaidTitle");
          body = laybyKind === "deposit" ? t("layby.returnBody") : t("layby.returnPaidBody");
        }
      }
      if (result.payment) {
        amount = formatPrice(Number(result.payment.amount));
        purchaseEventId = result.payment.id;
        purchaseValue = Number(result.payment.amount);
        purchaseContents = purchaseContentsFromPayment(result.payment);
      }
    } catch (err) {
      heading = "Payment not verified";
      body = presentCheckoutFailure(err, t("checkout.paymentConfirmFailed"), "return");
    }
  }

  return (
    <div className="page-shell py-8">
      <Breadcrumbs
        items={[
          { href: "/", label: "Home" },
          { href: "/checkout", label: "Checkout" },
          { label: "Return" },
        ]}
      />
      <ClearCartOnPaid paid={paid && laybyKind !== "instalment"} />
      <MetaPurchase
        paid={paid}
        eventId={purchaseEventId}
        value={purchaseValue}
        contents={purchaseContents}
      />
      <p className="mt-6 text-xs uppercase tracking-[0.2em] text-[var(--accent)]">
        {paid ? "Verified" : "Pending"}
      </p>
      <h1 className="mt-2 font-[family-name:var(--font-oswald)] text-3xl uppercase sm:text-4xl">
        {heading}
      </h1>
      <p className="mt-3 max-w-xl text-sm text-[var(--muted)]">{body}</p>
      {paid && !laybyId && (
        <p className="mt-3 max-w-xl rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--muted)]">
          {t("checkout.clearingNote")}
        </p>
      )}
      {paid && laybyId ? (
        <Link
          href={`/account/laybys/${laybyId}`}
          className="mt-4 inline-flex h-11 items-center rounded-full bg-[var(--accent)] px-6 text-sm font-semibold uppercase tracking-[0.08em] text-[#0c110b]"
        >
          {t("layby.viewLayby")}
        </Link>
      ) : null}
      {(ref || amount || orderId) && (
        <section className="mt-8 max-w-md rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 text-sm">
          {orderId && (
            <p className="flex justify-between gap-4">
              <span>Order</span>
              <span className="break-all font-medium">{orderId}</span>
            </p>
          )}
          {ref && (
            <p className="mt-2 flex justify-between gap-4">
              <span>Reference</span>
              <span className="break-all font-medium">{ref}</span>
            </p>
          )}
          {amount && (
            <p className="mt-2 flex justify-between">
              <span>Amount</span>
              <span className="font-semibold">{amount}</span>
            </p>
          )}
        </section>
      )}
      <div className="mt-8 flex flex-wrap gap-3">
        {paid ? (
          <>
            {user ? (
              <>
                <Button asChild>
                  <Link href="/account/orders">View orders</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/">Continue shopping</Link>
                </Button>
              </>
            ) : (
              <>
                <Button asChild>
                  <Link href="/">Continue shopping</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href="/login">Create an account</Link>
                </Button>
                <p className="basis-full text-xs text-[var(--muted)]">
                  Keep your order reference. An account is optional: it lets you see past orders and use layby.
                </p>
              </>
            )}
          </>
        ) : (
          <Button asChild>
            <Link href="/checkout">Back to checkout</Link>
          </Button>
        )}
      </div>
    </div>
  );
}
