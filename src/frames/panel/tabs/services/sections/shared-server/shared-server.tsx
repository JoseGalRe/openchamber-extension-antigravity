import { createSignal, onCleanup, Show, useContext } from 'solid-js';

import { Button } from 'frames/components/button/button.tsx';
import { Card } from 'frames/components/card/card.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { FieldRow } from 'frames/components/field-row/field-row.tsx';
import { Outcome } from 'frames/components/outcome/outcome.tsx';
import { ResourceView } from 'frames/components/resource-view/resource-view.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { Locale } from 'frames/locale/locale.ts';

import type { SharedServerSectionProps } from './shared-server.types.ts';
import type { ServerAction } from 'agy/commands/commands.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Shows the CLI host and manages the shared server when supported.
 *
 * @param props Service snapshot and server actions.
 *
 * @returns The host row and shared server controls.
 */
export function SharedServerSection(props: SharedServerSectionProps): JSX.Element {
  const { t } = useContext(Locale);
  const [pending, setPending] = createSignal<null | ServerAction>(null);
  const [busy, setBusy] = createSignal(false);
  const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);

  let isDisposed = false;

  onCleanup(() => {
    isDisposed = true;
  });

  function ask(action: ServerAction): void {
    setFeedback(null);
    setPending(action);
  }

  async function run(action: ServerAction): Promise<void> {
    setBusy(true);

    const result = await props.api.setServer(action);

    if (isDisposed) {
      return;
    }

    setPending(null);
    setBusy(false);
    setFeedback(result.ok ? { ok: result.value.ok, text: result.value.message } : { ok: false, text: result.message });
    await props.onRefresh();
  }

  return (
    <ResourceView errorTitle={t('services.unavailable')} lines={3} resource={props.services}>
      {(data) => (
        <>
          <FieldRow label={t('account.cli-host')} mono={true} value={data().machine} />

          <Show when={data().server !== 'unsupported'}>
            <Section id="services.server" title={t('services.server')} wide={true}>
              <Card>
                <Show fallback={<span class="muted">{t('services.unavailable')}</span>} when={data().server !== 'unknown'}>
                  <div class="row-start">
                    <span class="dot" data-tone={data().server === 'active' ? 'success' : 'warning'} />

                    <strong>{data().server === 'active' ? t('services.active') : t('services.inactive')}</strong>
                  </div>

                  <Show when={data().serverVersion}>
                    {(version) => <FieldRow label={t('services.version')} mono={true} value={version()} />}
                  </Show>

                  <Show when={data().turns !== null}>
                    <FieldRow label={t('services.turns')} value={String(data().turns)} />
                  </Show>

                  <div class="row-start">
                    <Show
                      fallback={(
                        <Button disabled={busy()} label={t('services.start')} onClick={() => ask('start')} size="sm" />
                      )}
                      when={data().server === 'active'}>
                      <Button
                        disabled={busy()}
                        label={t('services.restart')}
                        onClick={() => ask('restart')}
                        size="sm"
                        variant="outline"
                      />

                      <Button
                        disabled={busy()}
                        label={t('services.stop')}
                        onClick={() => ask('stop')}
                        size="sm"
                        variant="outline"
                      />
                    </Show>
                  </div>

                  <Show when={pending()}>
                    {(action) => (
                      <ConfirmRow
                        busy={busy()}
                        confirmLabel={action() === 'start'
                          ? t('services.start')
                          : (action() === 'stop' ? t('services.stop') : t('services.restart'))}
                        message={action() === 'start'
                          ? t('services.confirm-start')
                          : (action() === 'stop' ? t('services.confirm-stop') : t('services.confirm-restart'))}
                        onCancel={() => setPending(null)}
                        onConfirm={() => void run(action())}
                      />
                    )}
                  </Show>
                </Show>

                <Outcome feedback={feedback()} />
              </Card>
            </Section>
          </Show>
        </>
      )}
    </ResourceView>
  );
}
