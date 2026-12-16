import { guestStatusViewSchema } from '@openchamber/sdk/schemas';
import { describe, expect, it } from 'vite-plus/test';

import { statusView } from './status-view.ts';

import type { AccountSnapshot } from '../../agy/commands/commands.types.ts';

const ACCOUNT: AccountSnapshot = {
  auth: {
    signedIn: true,
    summary: 'Signed in',
  },
  binaryPath: '/bin/agy',
  credits: null,
  installed: true,
  login: null,
  usage: {
    groups: [{ buckets: [{ id: 'gemini-weekly', remaining_fraction: 0.77, window: 'weekly' }], name: 'Gemini' }],
    ok: true,
  },
};

describe('statusView', () => {
  it('uses the remaining share and does not invent the missing window', () => {
    const view = guestStatusViewSchema.parse(statusView(ACCOUNT, null));

    expect(view.summary).toBe('weekly 77% left');
    expect(view.rows).toHaveLength(2);
    expect(view.rows[1]).toMatchObject({ content: { tone: 'accent', value: 77 } });
  });

  it('does not leak quota across account changes or invent percentages for shared pools', () => {
    const signedOut = { ...ACCOUNT, auth: { signedIn: false, summary: 'Signed out' } };
    const shared = statusView({ ...ACCOUNT, usage: { groups: [], ok: true } }, 'en');

    expect(statusView(signedOut, 'en')).toMatchObject({ rows: [{ dot: 'warning' }], summary: 'Signed out' });
    expect(statusView({ ...signedOut, installed: false }, 'en').summary).toBe('CLI missing');
    expect(shared.rows[1]).toMatchObject({ text: 'Quota unavailable' });
  });
});
