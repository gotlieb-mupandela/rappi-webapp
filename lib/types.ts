export type SizeStock = {
  size: string;
  stock: number;
};

export type Product = {
  id: string;
  code: string;
  /**
   * Supplier line label. Read on the server (and on staff screens) for
   * classification. Public payloads omit it and send `line` instead.
   */
  item?: string;
  /** Shop section title derived from `item`. Empty string when `item` is empty. */
  line?: string;
  title: string;
  name: string;
  displayName: string;
  category: string;
  /** Extra hubs this SKU should appear in (primary hub stays `category`). */
  hubs?: string[];
  subcategory: string;
  gender: "men" | "women" | "kids" | "unisex";
  price: number;
  unitPrice: number;
  currency: "NAD";
  /** Supplier sheet label. Server and staff only. Omitted from public payloads. */
  sheetCategory?: string | null;
  totalQty: number;
  stockQty: number;
  badge: "new" | "offer" | null;
  sizeOptions: string[];
  sizes: SizeStock[];
  imageUrl: string;
  images: string[];
  description?: string;
  /** False hides the SKU from the storefront and blocks purchase (pack-price guard). */
  available?: boolean;
  /** Pre-season / upcoming supplier SKU shown as "Coming soon" while stock is 0. */
  comingSoon?: boolean;
  /**
   * Explicit pack-policy flag (from data/b2c-price-fix-data.json).
   * Drives pack UI (badge/title/disclaimer) without name sniffing.
   */
  sellAs?: "pack" | "assortment" | "multipack";
  /** Exact units per pack when the supplier states it; null/omitted = unknown. */
  packSize?: number | null;
};

/** Product fields persisted on each cart line so the client never loads the catalog JSON. */
export type CartLineSnapshot = {
  id: string;
  name: string;
  displayName: string;
  title: string;
  price: number;
  unitPrice: number;
  imageUrl: string;
  sizeStock: number;
  stockQty: number;
  category: string;
  subcategory: string;
  gender: Product["gender"];
  badge: Product["badge"];
  sellAs?: Product["sellAs"];
  packSize?: Product["packSize"];
};

export type CartLine = {
  code: string;
  size: string;
  qty: number;
} & CartLineSnapshot;

export type Order = {
  id: string;
  createdAt: string;
  email: string;
  name: string;
  phone?: string;
  address: string;
  city: string;
  country: string;
  shippingMethod: string;
  shippingCost: number;
  vatRate?: number;
  vatAmount?: number;
  items: Array<{
    code: string;
    name: string;
    size: string;
    qty: number;
    price: number;
  }>;
  subtotal: number;
  discountCode?: string;
  discountRate?: number;
  discountAmount?: number;
  total: number;
  status: "layby" | "reserved" | "preparing" | "shipped" | "delivered" | "cancelled";
  /** Delivery date promised to the customer (end of that day, Windhoek). */
  dueAt?: string;
  courier?: string;
  trackingNumber?: string;
  remote?: boolean;
};

export type User = {
  email: string;
  name: string;
  /** Storefront label source. Anything other than admin is shown as Customer. */
  role?: "customer" | "admin";
};
