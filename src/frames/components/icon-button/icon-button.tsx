import type { IconButtonProps } from './icon-button.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Square icon button with optional spinning state during refresh.
 *
 * @param props Button props.
 *
 * @returns Rendered button.
 */
export function IconButton(props: IconButtonProps): JSX.Element {
  return (
    <button
      aria-busy={props.turning ? 'true' : undefined}
      aria-label={props.label}
      class={props.turning ? 'icon-button turning' : 'icon-button'}
      disabled={props.disabled}
      onClick={() => props.onClick()}
      title={props.label}
      type="button">
      {props.children}
    </button>
  );
}
