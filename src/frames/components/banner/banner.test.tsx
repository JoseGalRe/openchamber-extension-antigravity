import { expect, it } from 'vite-plus/test';

import { mountView } from 'frames/testing/testing.ts';

import { Banner } from './banner.tsx';

it('shows both the title and the explanation', () => {
  const { dispose, root } = mountView(() => <Banner body="Try again later." title="Unavailable" tone="info" />);

  expect(root.textContent).toContain('Unavailable');
  expect(root.textContent).toContain('Try again later.');

  dispose();
});
