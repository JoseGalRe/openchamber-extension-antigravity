import type { QuotaProviderUsageData } from '@openchamber/sdk';

/**
 * What the Service needs from the outside.
 */
export type ServiceOptions = {
  /**
   * The Usage card now. A rejection is answered as a failed card.
   *
   * @example
   * ```ts
   * const readCard = async () => usageCard(await readUsage());
   * ```
   *
   * @returns The card.
   */
  readonly readCard: () => Promise<QuotaProviderUsageData>;
  /**
   * `OPENCHAMBER_SERVICE_TOKEN`: every request must carry it as its bearer. An empty token refuses every request.
   */
  readonly token: string;
};
