"use client";

import { useEffect, useState } from "react";
import type { CreatorCommissionStatus } from "@/lib/creators";
import { useAuth } from "@/lib/stores/auth";
import { createClient, isSupabaseConfigured } from "@/lib/supabase/client";

/** What my_creator_dashboard() returns for a signed-in creator. */
export type CreatorDashboard = {
  name: string;
  slug: string;
  rate: number;
  active: boolean;
  payoutDetails: string | null;
  clicks: number;
  clicks30d: number;
  orders: number;
  pending: number;
  approved: number;
  paid: number;
  sales: {
    created_at: string;
    base_amount: number;
    amount: number;
    status: CreatorCommissionStatus;
    available_at: string | null;
    is_layby: boolean;
    source: "link" | "code";
    discount_code: string | null;
    discount_amount: number | null;
  }[];
  codes: {
    code: string;
    /** Percent off for shoppers. */
    discount: number;
    /** Percent the creator earns. */
    rate: number;
    active: boolean;
    uses: number;
    uses30d: number;
    sales: number;
    earned: number;
  }[];
  /** Latest payout request that was not cancelled. */
  request: {
    created_at: string;
    amount: number;
    status: "open" | "paid" | "declined";
    resolved_at: string | null;
    decline_reason: string | null;
  } | null;
  payouts: { created_at: string; amount: number; reference: string | null }[];
};

// One lookup per signed-in user per page load: the account menu and the dashboard share it.
let cached: { userId: string; promise: Promise<CreatorDashboard | null> } | null = null;

function fetchDashboard(userId: string, fresh = false) {
  if (!fresh && cached?.userId === userId) return cached.promise;
  const promise = (async () => {
    const { data, error } = await createClient().rpc("my_creator_dashboard");
    if (error || !data || typeof data !== "object") return null;
    return data as unknown as CreatorDashboard;
  })().catch(() => null);
  cached = { userId, promise };
  return promise;
}

/** undefined while loading, null when the signed-in user is not a creator. */
export function useCreatorDashboard(opts: { fresh?: boolean; version?: number } = {}) {
  const userId = useAuth((s) => s.user?.email ?? null);
  const [result, setResult] = useState<{ userId: string; data: CreatorDashboard | null } | null>(null);
  const fresh = opts.fresh === true;
  const version = opts.version ?? 0;
  const enabled = Boolean(userId) && isSupabaseConfigured();

  useEffect(() => {
    if (!enabled || !userId) return;
    let live = true;
    void fetchDashboard(userId, fresh || version > 0).then((data) => {
      if (live) setResult({ userId, data });
    });
    return () => {
      live = false;
    };
  }, [enabled, userId, fresh, version]);

  if (!enabled) return null;
  return result?.userId === userId ? result.data : undefined;
}
