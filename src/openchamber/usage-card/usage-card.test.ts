import { quotaProviderSchemasV1 } from '@openchamber/sdk/schemas';
import { describe, expect, it } from 'vite-plus/test';

import spanish from '../i18n/locales/es.json' with { type: 'json' };

import { failedCard, usageCard } from './usage-card.ts';

import type { UsageGroup } from '../../agy/usage/usage.types.ts';

const GEMINI: UsageGroup = {
  buckets: [
    {
      id: 'gemini-weekly',
      remaining_fraction: 0.9905038475990295,
      reset_time: '2026-12-02T02:20:23Z',
      window: 'weekly',
    },
    {
      id: 'gemini-5h',
      remaining_fraction: 0.9668623805046082,
      reset_time: '2026-11-25T20:26:43Z',
      window: '5h',
    },
  ],
  name: 'Gemini Models',
};

const GROUPS: UsageGroup[] = [
  GEMINI,
  {
    buckets: [
      {
        id: '3p-5h',
        remaining_fraction: 0.1,
        reset_time: '2026-11-25T20:00:00Z',
        window: '5h',
      },
    ],
    name: 'Claude and GPT models',
  },
];

/**
 * Checks a card with the strict schema OpenChamber parses it with: one bad window fails the whole answer.
 *
 * @param card Candidate usage card payload to validate.
 */
function expectParses(card: unknown): void {
  const parsed = quotaProviderSchemasV1.usage.safeParse(card);

  expect(parsed.success ? 'ok' : JSON.stringify(parsed.error.issues)).toBe('ok');
}

describe('usageCard', () => {
  it('localizes window names without changing bucket ids, ordering, measurements or literal group names', () => {
    const reading = {
      groups: [...GROUPS, {
        buckets: [{ id: 'extra-5h', remaining_fraction: 0.5, window: '5h' }],
        name: 'Custom group',
      }],
      ok: true,
    } as const;

    const card = usageCard(reading, 'es');
    const fallback = usageCard(reading, 'und-x-test');

    expectParses(card);
    expect(card.planLabel).toBe(spanish.quota.plan);

    expect(Object.keys(card.usage?.windows ?? {})).toEqual([
      'Gemini (5h)',
      `Gemini (${spanish.quota.weekly})`,
      `${spanish.quota.others} (5h)`,
      'Custom group (5h)',
    ]);

    expect(fallback.planLabel).toBe('Gemini models');
    expect(Object.values(card.usage?.windows ?? {})).toEqual(Object.values(fallback.usage?.windows ?? {}));
  });

  it('keeps a measured empty window when a sibling share is unknown', () => {
    const unknown = { id: 'gemini-weekly', window: 'weekly' };
    const empty = { id: 'gemini-5h', remaining_fraction: 0, window: '5h' };
    const card = usageCard({ groups: [{ buckets: [unknown, empty], name: 'Gemini' }], ok: true });

    expectParses(card);
    expect(card.usage?.windows).toEqual({ 'Gemini (5h)': { resetAt: null, usedPercent: 100, windowSeconds: 18_000 } });

    expect(usageCard({ groups: [{ buckets: [unknown], name: 'Gemini' }], ok: true })).toMatchObject({
      error: 'agy could not determine the remaining quota.',
      ok: false,
    });
  });

  it('shows the Gemini group’s 5-hour and weekly windows, and the other groups as windows of their own', () => {
    const card = usageCard({ groups: GROUPS, ok: true });

    expectParses(card);

    expect(card).toEqual({
      configured: true,
      ok: true,
      planLabel: 'Gemini models',
      usage: {
        windows: {
          'Gemini (5h)': {
            resetAt: Date.parse('2026-11-25T20:26:43Z'),
            usedPercent: 3.3,
            windowSeconds: 18_000,
          },
          'Gemini (weekly)': {
            resetAt: Date.parse('2026-12-02T02:20:23Z'),
            usedPercent: 0.9,
            windowSeconds: 604_800,
          },
          'Others (5h)': {
            resetAt: Date.parse('2026-11-25T20:00:00Z'),
            usedPercent: 90,
            windowSeconds: 18_000,
          },
        },
      },
    });
  });

  it('shows the Claude and GPT group as agy 1.5.27 lists it, as Others, with 0% on a window not used yet', () => {
    const card = usageCard({
      groups: [
        GEMINI,
        {
          buckets: [
            { id: '3p-weekly', remaining_fraction: 1, window: 'weekly' },
            { id: '3p-5h', remaining_fraction: 0.75, window: '5h' },
          ],
          name: 'Claude and GPT models',
        },
      ],
      ok: true,
    });

    expectParses(card);

    expect(card.usage?.windows['Others (5h)']).toEqual({ resetAt: null, usedPercent: 25, windowSeconds: 18_000 });
    expect(card.usage?.windows['Others (weekly)']).toEqual({ resetAt: null, usedPercent: 0, windowSeconds: 604_800 });
  });

  it('finds the Gemini group wherever /usage lists it', () => {
    expect(usageCard({ groups: GROUPS.toReversed(), ok: true })).toEqual(usageCard({ groups: GROUPS, ok: true }));
  });

  it('explains an informational quota without inventing percentages for a shared pool', () => {
    const card = usageCard({ groups: [{ buckets: [], name: 'Shared pool' }], ok: true });

    expect(card).toMatchObject({
      configured: true,
      error: expect.stringContaining('no metered windows'),
      ok: false,
      usage: null,
    });
  });

  it('keeps the other groups’ windows within OpenChamber’s limit', () => {
    const others: UsageGroup[] = Array.from({ length: 40 }, (_, index) => ({
      buckets: [
        { id: `other-${index}-5h`, remaining_fraction: 1, window: '5h' },
        { id: `other-${index}-weekly`, remaining_fraction: 1, window: 'weekly' },
      ],
      name: `Group ${index}`,
    }));

    const many = usageCard({ groups: [GEMINI, ...others], ok: true });

    expectParses(many);
    expect(Object.keys(many.usage?.windows ?? {})).toHaveLength(32);
    expect(Object.keys(many.usage?.windows ?? {}).slice(0, 3)).toEqual(['Gemini (5h)', 'Gemini (weekly)', 'Others (5h)']);
    expect(Object.keys(usageCard({ groups: [GEMINI], ok: true }).usage?.windows ?? {})).toHaveLength(2);
  });

  it('shows 0% with no reset on a window not used yet, and keeps percentages between 0 and 100', () => {
    const card = usageCard({
      groups: [
        {
          buckets: [
            { id: 'gemini-5h', remaining_fraction: 1, reset_time: '1970-01-01T00:00:00Z', window: '5h' },
            { id: 'gemini-weekly', remaining_fraction: -0.2, reset_time: 'soon', window: 'weekly' },
          ],
          name: 'Gemini Models',
        },
      ],
      ok: true,
    });

    expectParses(card);
    expect(card.usage?.windows['Gemini (5h)']).toEqual({ resetAt: null, usedPercent: 0, windowSeconds: 18_000 });
    expect(card.usage?.windows['Gemini (weekly)']).toEqual({ resetAt: null, usedPercent: 100, windowSeconds: 604_800 });
  });

  it('shows 0% on a window with nothing used, with the reset agy gives it', () => {
    const card = usageCard({
      groups: [
        {
          buckets: [{ id: 'gemini-5h', remaining_fraction: 1, reset_time: '2026-11-25T20:26:43Z', window: '5h' }],
          name: 'Gemini Models',
        },
      ],
      ok: true,
    });

    expectParses(card);

    expect(card.usage?.windows['Gemini (5h)']).toEqual({
      resetAt: Date.parse('2026-11-25T20:26:43Z'),
      usedPercent: 0,
      windowSeconds: 18_000,
    });
  });

  it('fails as a configured card with the reason, or not configured without agy', () => {
    const cards = [
      usageCard({ error: 'x'.repeat(5000), installed: true, ok: false }),
      usageCard({ groups: [], ok: true }),
      usageCard({
        groups: [
          { buckets: [{ id: 'gemini-1d', remaining_fraction: 1, reset_time: '', window: '1d' }], name: 'Gemini Models' },
        ],
        ok: true,
      }),
    ];

    for (const card of cards) {
      expectParses(card);
      expect(card).toMatchObject({ configured: true, ok: false, usage: null });
    }

    expect(usageCard({ error: 'agy is not installed', installed: false, ok: false })).toMatchObject({ configured: false });
    expect(failedCard('boom')).toEqual({ configured: true, error: 'boom', ok: false, usage: null });
  });
});
