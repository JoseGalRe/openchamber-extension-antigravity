import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { OpenPanelIcon } from './open-panel-icon.tsx';

it('leaves the open action name to the host button', () => {
  const { dispose, root } = mountView(() => <OpenPanelIcon />);

  expect(root.firstElementChild?.getAttribute('aria-hidden')).toBe('true');

  dispose();
});
