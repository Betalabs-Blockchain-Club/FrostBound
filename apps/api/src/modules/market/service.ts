import {
  POLYGON_AMOY_CHAIN_ID,
  SNOWFLAKE_POL_RATE_WEI,
  type MarketCatalogueItem,
} from "@frostbound/contracts";
import { AUTHORITATIVE_MARKET_CATALOGUE } from "./catalogue.js";

export interface MarketServiceConfig {
  catalogue?: readonly MarketCatalogueItem[] | undefined;
}

export class MarketService {
  private readonly items: readonly MarketCatalogueItem[];
  private readonly itemsById: Map<string, MarketCatalogueItem>;

  constructor(config: MarketServiceConfig = {}) {
    this.items = config.catalogue ?? AUTHORITATIVE_MARKET_CATALOGUE;
    this.itemsById = new Map(this.items.map((item) => [item.id, item]));
  }

  async initialize(): Promise<void> {
    // Nothing to load: the catalogue is in the code.
  }

  listCatalogue(): {
    items: readonly MarketCatalogueItem[];
    snowflakeRateWei: string;
    chainId: typeof POLYGON_AMOY_CHAIN_ID;
    pricingNote: string;
  } {
    return {
      items: this.items.map((item) => this.adjust(item)),
      snowflakeRateWei: SNOWFLAKE_POL_RATE_WEI,
      chainId: POLYGON_AMOY_CHAIN_ID,
      pricingNote: "Canonical on-chain prices are integer wei.",
    };
  }

  /** An administrator's price and availability, over the catalogue's. */
  adjust: (item: MarketCatalogueItem) => MarketCatalogueItem = (item) => item;

  getItem(itemId: string): MarketCatalogueItem | undefined {
    const item = this.itemsById.get(itemId);
    return item && this.adjust(item);
  }
}
