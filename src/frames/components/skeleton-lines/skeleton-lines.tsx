import { For } from 'solid-js';

import type { SkeletonLinesProps } from './skeleton-lines.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Skeleton placeholder bars shown while loading initial data.
 *
 * @param props Line count.
 *
 * @returns Rendered skeleton bars.
 */
export function SkeletonLines(props: SkeletonLinesProps): JSX.Element {
  const widths = (): readonly string[] => Array.from({ length: props.count }, (_, index) => (index % 2 === 0 ? '85%' : '62%'));

  return (
    <div aria-busy="true" class="card">
      <For each={widths()}>{(width) => <div class="skeleton" style={{ width }} />}</For>
    </div>
  );
}
