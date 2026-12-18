import type { CardProps } from './card.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Surface card grouping related controls or metadata.
 *
 * @param props Card props.
 *
 * @returns Rendered card.
 */
export function Card(props: CardProps): JSX.Element {
  return <div class={props.class ? `card ${props.class}` : 'card'}>{props.children}</div>;
}
