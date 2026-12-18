import { onSettled, useContext } from 'solid-js';

import { Locale } from 'frames/locale/locale.ts';

import { Button } from '../button/button.tsx';

import type { ConfirmRowProps } from './confirm-row.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Inline confirmation row used before destructive or session-changing actions.
 *
 * @param props Confirmation props.
 *
 * @returns Rendered confirmation row.
 */
export function ConfirmRow(props: ConfirmRowProps): JSX.Element {
  const { t } = useContext(Locale);

  let row: HTMLDivElement | undefined;

  onSettled(() => row?.querySelector('button')?.focus());

  return (
    <div
      class="confirm-row"
      ref={(element) => {
        row = element;
      }}
      role="alert">
      <span>{props.message}</span>

      <div class="row-start">
        <Button disabled={Boolean(props.busy)} label={t('common.cancel')} onClick={() => props.onCancel()} size="sm" variant="ghost" />

        <Button
          disabled={Boolean(props.busy)}
          label={props.confirmLabel}
          onClick={() => props.onConfirm()}
          size="sm"
          variant={props.confirmVariant ?? 'destructive'}
        />
      </div>
    </div>
  );
}
