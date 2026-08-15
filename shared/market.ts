/**
 * Market-specific facts that must travel together when Kề is deployed.
 *
 * This is deliberately a registry, not a market switcher. Vietnam is the only
 * shipped profile today; a future market must add its validated locale bundle,
 * provider integrations, and safety review before it can become selectable.
 */
export type MarketProfile = {
    /** Stable deployment key, not a display name. */
    id: string;
    /** ISO 3166-1 alpha-2 country code. */
    countryCode: string;
    /** BCP-47 locale used for market-level dates, numbers, and copy review. */
    locale: string;
    /** IANA time-zone identifier. */
    timezone: string;
    /** ISO 4217 currency code. */
    currency: string;
    /** Medical emergency service number for this market. */
    medicalEmergencyNumber: string;
    /** Identifiers for the provider registries validated for this market. */
    providerSetIds: {
        rides: string;
        pharmacies: string;
    };
};

export const MARKET_PROFILES = {
    vietnam: {
        id: "vietnam",
        countryCode: "VN",
        locale: "vi-VN",
        timezone: "Asia/Ho_Chi_Minh",
        currency: "VND",
        medicalEmergencyNumber: "115",
        providerSetIds: {
            rides: "vietnam-rides",
            pharmacies: "vietnam-pharmacies",
        },
    },
} as const satisfies Record<string, MarketProfile>;

export type MarketId = keyof typeof MARKET_PROFILES;

/** Vietnam is the current and only supported market. */
export const DEFAULT_MARKET_ID: MarketId = "vietnam";
export const DEFAULT_MARKET = MARKET_PROFILES[DEFAULT_MARKET_ID];

export function getMarketProfile(marketId: MarketId = DEFAULT_MARKET_ID) {
    return MARKET_PROFILES[marketId];
}
