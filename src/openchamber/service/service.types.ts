import type { AgyClient } from '../../agy/commands/commands.types.ts';
import type { Jobs } from '../jobs/jobs.types.ts';
import type { QuotaProviderUsageData } from '@openchamber/sdk';

/**
 * What the Service needs from the outside.
 */
export type ServiceOptions = {
  /**
   * Optional high-level `agy` CLI client backing the Panel and Work Status routes.
   */
  readonly client?: AgyClient;
  /**
   * The job store behind the action routes; a new one with a 12-second reply wait when omitted (tests pass a shorter
   * one).
   */
  readonly jobs?: Jobs;
  /**
   * The Usage card now. A rejection is answered as a failed card.
   *
   * @param locale Host language for this request, or English when missing or invalid.
   *
   * @example
   * ```ts
   * const readCard = async (locale: string) => usageCard(await usage.get(), locale);
   * ```
   *
   * @returns The card.
   */
  readonly readCard: (locale: string) => Promise<QuotaProviderUsageData>;
  /**
   * `OPENCHAMBER_SERVICE_TOKEN`: every request must carry it as its bearer. An empty token refuses every request.
   */
  readonly token: string;
};

/**
 * What a `POST` handler answers: the HTTP status and the JSON body.
 */
export type RouteAnswer = {
  /**
   * The value sent as JSON.
   */
  readonly body: unknown;
  /**
   * The HTTP status: `200`, `409`/`429` for an action refused because `agy` is busy, or `502` for a preview `agy` did
   * not answer.
   */
  readonly status: number;
};
