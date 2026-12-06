# Weekly Joma price and stock replay

The December 4 verified supplier snapshot was replayed against a scratch copy of the 11,183-row catalog. One existing in-stock product was removed from the snapshot with a confirmed miss. Another was removed with a lookup error. No scheduler, network crawler, or production service was run.

- Confirmed miss: the row remained in the catalog, all size counts went to zero, and the product became unavailable without being added to the hidden list.
- Lookup error: the product row stayed byte-for-byte equivalent when parsed.
- Legacy rows: 1,389 priced products previously hidden due to supplier delisting became eligible for the existing sold-out display. Pack-policy hidden rows stayed ineligible.
- Pricing: 1,963 accepted changes matched the prior audit's count (407 increases and 1,556 decreases). The replay flagged 454 exact-match rows for review and excluded 231 protected padel and pickleball rows. Accepted price changes applied to exact supplier codes only.
- The catalog check passed, along with pack-price and pack-label checks against the projected listing data.
- A local mock exercised the database price path in dry-run mode, after a successful earlier write, with a conflicting admin price, and with a price change during the conditional write.

The runner still needs a combined test with the integrated product and media branches before a live run. Live Supabase writes and durable Cloud state have not been tested.
