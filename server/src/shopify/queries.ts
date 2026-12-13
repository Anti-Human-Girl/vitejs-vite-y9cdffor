/**
 * Read-only Admin GraphQL queries (API version pinned in SHOPIFY_API_VERSION, default 2026-10).
 * Field names were checked against the live 2026-10 schema.
 */

export const SHOP_OVERVIEW_QUERY = /* GraphQL */ `
  query OakOutlayShopOverview {
    shop {
      id
      name
      email
      contactEmail
      myshopifyDomain
      primaryDomain { host url }
      currencyCode
      ianaTimezone
      plan { publicDisplayName }
    }
    productsCount { count }
  }
`;

export type ShopOverviewData = {
  shop: {
    id: string;
    name: string;
    email: string;
    contactEmail: string;
    myshopifyDomain: string;
    primaryDomain: { host: string; url: string };
    currencyCode: string;
    ianaTimezone: string;
    plan: { publicDisplayName: string };
  };
  productsCount: { count: number } | null;
};

/** Requires the read_legal_policies permission. */
export const SHOP_POLICIES_QUERY = /* GraphQL */ `
  query OakOutlayShopPolicies {
    shop {
      shopPolicies {
        id
        type
        title
        body
        url
        createdAt
        updatedAt
      }
    }
  }
`;

export type ShopPolicyType =
  | 'CONTACT_INFORMATION'
  | 'LEGAL_NOTICE'
  | 'PRIVACY_POLICY'
  | 'REFUND_POLICY'
  | 'SHIPPING_POLICY'
  | 'SUBSCRIPTION_POLICY'
  | 'TERMS_OF_SALE'
  | 'TERMS_OF_SERVICE';

export type ShopPolicy = {
  id: string;
  type: ShopPolicyType;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  updatedAt: string;
};

export type ShopPoliciesData = { shop: { shopPolicies: ShopPolicy[] } };
