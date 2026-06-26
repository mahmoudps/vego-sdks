/**
 * `/products/*` — product catalogue (RFC §13.2).
 *
 * The catalogue is read-only from the SDK — products are managed via
 * YAML files under ``/etc/vego/products`` and reloaded by ops.
 */

import type { VegoClient } from "../client.js";
import type { CommandMatrixEntry } from "../types.js";

export type ProductLifecycle = "proposed" | "active" | "deprecated" | "retired";
export type DataClassification = "public" | "internal" | "confidential";

export interface ProductBindingOut {
  device_kind?: string | null;
  hardware_type?: string | null;
  vendor?: string | null;
  notes?: string | null;
  [k: string]: unknown;
}

export interface ProductSmartRuleOut {
  key: string;
  description?: string | null;
  threshold?: number | null;
  [k: string]: unknown;
}

export interface ProductDocOut {
  filename: string;
  title?: string | null;
  mime?: string | null;
  bytes?: number | null;
}

export interface Product {
  slug: string;
  company: string;
  product: string;
  display_name: string;
  description: string;
  device_kind: string;
  hardware_type_codes: string[];
  twin_visual: string | null;
  lifecycle_state: ProductLifecycle;
  successor_product: string | null;
  data_classification: DataClassification;
  retention_days: number | null;
  capabilities: string[];
  command_matrix?: CommandMatrixEntry[];
  bindings: ProductBindingOut[];
  smart_rules: ProductSmartRuleOut[];
  docs: ProductDocOut[];
  notes: string;
}

export interface ProductCatalogResponse {
  data: Product[];
  meta: {
    total: number;
    products: number;
    bindings: number;
    companies: number;
  };
}

export class ProductsResource {
  constructor(private readonly c: VegoClient) {}

  /** GET /api/v1/products — catalogue + summary counts. */
  list(
    params: { company?: string; status_filter?: string } = {},
  ): Promise<ProductCatalogResponse> {
    return this.c.request("GET", "/api/v1/products", {
      query: params as Record<string, unknown>,
    });
  }

  /** GET /api/v1/products/{slug} — one product. */
  get(slug: string): Promise<Product> {
    return this.c.request(
      "GET",
      `/api/v1/products/${encodeURIComponent(slug)}`,
    );
  }

  /** GET /api/v1/products/{slug}/docs/{filename} — binary product doc.
   *
   *  Returns a ``Blob``; on the browser you can plug it into an
   *  ``<iframe src=URL.createObjectURL(blob)>`` or a download anchor.
   *  On Node 18+ use ``await blob.arrayBuffer()`` to persist. */
  doc(slug: string, filename: string): Promise<Blob> {
    return this.c.request<Blob>(
      "GET",
      `/api/v1/products/${encodeURIComponent(slug)}/docs/${encodeURIComponent(filename)}`,
      { headers: { Accept: "application/octet-stream" } },
    );
  }

  /** Browser-only convenience — same URL the engine renders for direct
   *  iframe embeds. The auth token is NOT appended; callers must use a
   *  short-lived signed URL flow (RFC §13.2.4) or proxy the request. */
  docUrl(baseUrl: string, slug: string, filename: string): string {
    return `${baseUrl.replace(/\/+$/, "")}/api/v1/products/${encodeURIComponent(slug)}/docs/${encodeURIComponent(filename)}`;
  }
}
