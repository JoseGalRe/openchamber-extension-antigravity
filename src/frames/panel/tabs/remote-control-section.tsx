import { createSignal, onCleanup, Show } from 'solid-js';

import { httpsUrlOf } from '../../service-client/service-client.ts';
import { Badge, Button, Card, ConfirmRow, FieldRow, Outcome, ResourceView, Section, TextField, Toggle } from '../../ui/ui.tsx';

import type { CommandActionResult } from '../../../agy/commands/commands.types.ts';
import type { ServiceResult } from '../../service-client/service-client.types.ts';
import type { ActionFeedback } from '../../ui/ui.types.ts';
import type { RemoteControlSectionProps } from '../panel.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Remote Control section of the Account tab: the daemon's status and instance, a link to the instance in Antigravity,
 * and starting or (after an inline confirmation) stopping the daemon.
 *
 * @param props Remote Control state and callbacks.
 *
 * @returns Rendered Remote Control section, spanning both columns of a wide tab.
 */
export function RemoteControlSection(props: RemoteControlSectionProps): JSX.Element {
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
    <Section title="Remote Control" wide={true}>
      <ResourceView errorTitle="Remote Control unavailable" lines={3} resource={props.remoteControl}>
        {(rc) => (
          <Card>
            <div class="row">
              <div class="row-start">
                <span class="dot" data-tone={rc().active ? 'success' : 'warning'} />

                <strong>Daemon</strong>
              </div>

              <Badge label={rc().rawStatus} tone={rc().active ? 'success' : 'neutral'} />
            </div>

            <Show when={rc().instanceName}>
              <div class="field-list">
                <FieldRow label="Instance" mono={true} value={rc().instanceName} />
              </div>
            </Show>

            <Show when={!rc().active}>
              <TextField
                disabled={isBusy()}
                label="Instance name (optional)"
                onChange={setInstanceName}
                placeholder="Use agy default"
                value={instanceName()}
              />

              <Toggle
                checked={isSessionOnly()}
                disabled={isBusy()}
                label="Stop at OS logout instead of starting at boot"
                onChange={setSessionOnly}
              />
            </Show>

            <div class="row-start">
              <Show
                fallback={(
                  <Button
                    disabled={isBusy()}
                    label="Start daemon"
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
                  label="Stop daemon"
                  onClick={() => setConfirmingStop(true)}
                  size="sm"
                  variant="outline"
                />
              </Show>

              <Show when={httpsUrlOf(rc().instanceUrl)}>
                {(url) => (
                  <Button
                    label="Open in Antigravity"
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
                confirmLabel="Stop daemon"
                message="Stop the Remote Control daemon? This instance is unregistered until you start it again."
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
