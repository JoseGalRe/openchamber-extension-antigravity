import { createSignal, onCleanup, Show, useContext } from 'solid-js';

import { httpsUrlOf } from 'frames/client/client.ts';
import { Badge } from 'frames/components/badge/badge.tsx';
import { Button } from 'frames/components/button/button.tsx';
import { Card } from 'frames/components/card/card.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { FieldRow } from 'frames/components/field-row/field-row.tsx';
import { Outcome } from 'frames/components/outcome/outcome.tsx';
import { ResourceView } from 'frames/components/resource-view/resource-view.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { Toggle } from 'frames/components/toggle/toggle.tsx';
import { Locale } from 'frames/locale/locale.ts';
import { DAEMON_STATES } from 'openchamber/i18n/i18n.messages.ts';
import { messageText } from 'openchamber/i18n/i18n.ts';

import type { RemoteControlSectionProps } from './remote-control.types.ts';
import type { CommandActionResult } from 'agy/commands/commands.types.ts';
import type { ServiceResult } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Remote Control section of the Services tab: the daemon's status and instance, a link to the instance in Antigravity,
 * and starting or (after an inline confirmation) stopping the daemon.
 *
 * @param props Remote Control state and callbacks.
 *
 * @returns Rendered Remote Control section, spanning both columns of a wide tab.
 */
export function RemoteControlSection(props: RemoteControlSectionProps): JSX.Element {
  const { t } = useContext(Locale);

  function daemonLabel(status: string): string {
    const state = DAEMON_STATES.get(status.toLowerCase());

    return state ? messageText(state, t) : t('remote-control.read-failed', { detail: status });
  }

  const [isBusy, setBusy] = createSignal(false);
  const [isConfirmingStop, setConfirmingStop] = createSignal(false);
  const [instanceName, setInstanceName] = createSignal('');
  const [isSessionOnly, setSessionOnly] = createSignal(false);
  const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);

  let isDisposed = false;

  onCleanup(() => {
    isDisposed = true;
  });

  async function runAction(running: Promise<ServiceResult<CommandActionResult>>): Promise<void> {
    setBusy(true);
    setFeedback(null);

    const result = await running;

    if (isDisposed) {
      return;
    }

    setBusy(false);
    setConfirmingStop(false);
    setFeedback(result.ok ? { ok: result.value.ok, text: result.value.message } : { ok: false, text: result.message });

    if (result.ok) {
      await props.onRefresh();
    }
  }

  return (
    <Section
      defaultCollapsed={true}
      id="services.remote"
      summary={props.remoteControl.value && daemonLabel(props.remoteControl.value.rawStatus)}
      title={t('remote-control.title')}
      wide={true}>
      <ResourceView errorTitle={t('remote-control.unavailable')} lines={3} resource={props.remoteControl}>
        {(rc) => (
          <Card>
            <div class="row">
              <div class="row-start">
                <span class="dot" data-tone={rc().active ? 'success' : 'warning'} />

                <strong>{t('remote-control.daemon')}</strong>
              </div>

              <Badge label={daemonLabel(rc().rawStatus)} tone={rc().active ? 'success' : 'neutral'} />
            </div>

            <Show when={rc().account}>
              {(account) => <FieldRow label={t('remote-control.account')} mono={true} value={account()} />}
            </Show>

            <Show when={rc().instanceName}>
              <div class="field-list">
                <FieldRow label={t('remote-control.instance')} mono={true} value={rc().instanceName} />
              </div>
            </Show>

            <Show when={!rc().active}>
              <TextField
                disabled={isBusy()}
                label={t('remote-control.instance-name')}
                onChange={setInstanceName}
                placeholder={t('remote-control.use-default')}
                value={instanceName()}
              />

              <Toggle
                checked={isSessionOnly()}
                disabled={isBusy()}
                label={t('remote-control.stop-at-logout')}
                onChange={setSessionOnly}
              />
            </Show>

            <div class="row-start">
              <Show
                fallback={(
                  <Button
                    disabled={isBusy()}
                    label={t('remote-control.start')}
                    onClick={() => {
                      const name = instanceName().trim();

                      void runAction(props.api.setRemoteControl({
                        action: 'start',
                        ...(name && { name }),
                        ...(isSessionOnly() && { session: true }),
                      }));
                    }}
                    size="sm"
                    variant="default"
                  />
                )}
                when={rc().active}>
                <Button
                  disabled={isBusy()}
                  label={t('remote-control.stop')}
                  onClick={() => setConfirmingStop(true)}
                  size="sm"
                  variant="outline"
                />
              </Show>

              <Show when={httpsUrlOf(rc().instanceUrl)}>
                {(url) => (
                  <Button
                    label={t('remote-control.open')}
                    onClick={() => void props.onOpenUrl(url()).then((outcome) => setFeedback(outcome))}
                    size="sm"
                    variant="outline"
                  />
                )}
              </Show>
            </div>

            <Show when={isConfirmingStop()}>
              <ConfirmRow
                busy={isBusy()}
                confirmLabel={t('remote-control.stop')}
                message={t('remote-control.confirm-stop')}
                onCancel={() => setConfirmingStop(false)}
                onConfirm={() => void runAction(props.api.setRemoteControl({ action: 'stop' }))}
              />
            </Show>

            <Outcome feedback={feedback()} />
          </Card>
        )}
      </ResourceView>
    </Section>
  );
}
