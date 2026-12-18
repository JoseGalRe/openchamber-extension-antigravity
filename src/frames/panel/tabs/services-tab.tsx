import { createSignal, onCleanup, Show, useContext } from 'solid-js';

import { Locale } from '../../locale/locale.ts';
import { Button, Card, ConfirmRow, FieldRow, Outcome, ResourceView, Section } from '../../ui/ui.tsx';

import { RemoteControlSection } from './remote-control-section.tsx';

import type { ServerAction } from '../../../agy/commands/commands.types.ts';
import type { ActionFeedback } from '../../ui/ui.types.ts';
import type { ServicesTabProps } from '../panel.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Shared server and Remote Control on the CLI host.
 *
 * @param props Service snapshots and host actions.
 *
 * @returns The services tab.
 */
export function ServicesTab(props: ServicesTabProps): JSX.Element {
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
    <div class="tab-grid">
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

      <RemoteControlSection
        api={props.api}
        onOpenUrl={props.onOpenUrl}
        onRefresh={props.onRefreshRemoteControl}
        remoteControl={props.remoteControl}
      />
    </div>
  );
}
