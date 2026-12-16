import { createSignal, For, onCleanup, Show, useContext } from 'solid-js';

import { UPDATE_COMPLETED, UPDATE_FAILED } from '../../locale/locale.messages.ts';
import { Locale } from '../../locale/locale.ts';
import { Banner, Button, Card, ConfirmRow, FieldRow, Outcome, ResourceView, Section } from '../../ui/ui.tsx';

import type { ActionFeedback } from '../../ui/ui.types.ts';
import type { DiagnosticsTabProps } from '../panel.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Diagnostics tab: `agy` binary path, installed version, CLI updates, OpenCode bundled plugin status,
 * duplicate global install warning, and latest release notes.
 *
 * @param props Diagnostics snapshot and refresh callback.
 *
 * @returns Rendered Diagnostics workspace.
 */
export function DiagnosticsTab(props: DiagnosticsTabProps): JSX.Element {
  const { notify, t } = useContext(Locale);

  const [isUpdating, setUpdating] = createSignal(false);
  const [isConfirmingUpdate, setConfirmingUpdate] = createSignal(false);
  const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);

  let isDisposed = false;

  onCleanup(() => {
    isDisposed = true;
  });

  async function handleUpdate(): Promise<void> {
    setUpdating(true);
    setFeedback(null);

    const result = await props.api.runUpdate();

    if (isDisposed) {
      return;
    }

    setUpdating(false);
    setConfirmingUpdate(false);

    if (!result.ok) {
      setFeedback({ ok: false, text: result.message });

      return;
    }

    notify(result.value.ok ? UPDATE_COMPLETED : UPDATE_FAILED);
    setFeedback({ ok: result.value.ok, text: result.value.message });

    await props.onRefresh();
  }

  return (
    <ResourceView errorTitle={t('diagnostics.unavailable')} lines={4} resource={props.diagnostics}>
      {(diag) => (
        <div class="tab-grid">
          <Section title={t('diagnostics.title')}>
            <Show when={diag().globalPlugin.hasDuplicate}>
              <Banner
                body={t('diagnostics.duplicate-description', {
                  location: diag().globalPlugin.location ?? t('diagnostics.global-config'),
                })}
                title={t('diagnostics.duplicate-title')}
                tone="warning"
              />
            </Show>

            <Card>
              <div class="field-list">
                <FieldRow label={t('diagnostics.binary')} mono={true} value={diag().binaryPath ?? t('common.not-found')} />

                <FieldRow label={t('diagnostics.cli-version')} mono={true} value={diag().agyVersion ?? t('common.unavailable')} />

                <FieldRow label={t('diagnostics.extension-version')} mono={true} value={diag().extensionVersion} />

                <FieldRow label={t('diagnostics.bundled-plugin')} mono={true} value={diag().bundledPluginVersion} />
              </div>

              <div class="row-start">
                <Button
                  disabled={isUpdating() || !diag().installed}
                  label={isUpdating() ? t('diagnostics.updating') : t('diagnostics.update-cli')}
                  onClick={() => setConfirmingUpdate(true)}
                  size="sm"
                  variant="outline"
                />
              </div>

              <Show when={isConfirmingUpdate()}>
                <ConfirmRow
                  busy={isUpdating()}
                  confirmLabel={t('diagnostics.update')}
                  message={t('diagnostics.confirm-update')}
                  onCancel={() => setConfirmingUpdate(false)}
                  onConfirm={() => void handleUpdate()}
                />
              </Show>

              <Outcome feedback={feedback()} />
            </Card>
          </Section>

          <Section title={t('diagnostics.release-notes')}>
            <Card>
              <Show
                fallback={<p class="empty-state">{t('diagnostics.notes-unavailable')}</p>}
                when={diag().changelogNotes.length > 0}>
                <ul class="changelog-list">
                  <For each={diag().changelogNotes}>{(note) => <li>{note}</li>}</For>
                </ul>
              </Show>
            </Card>
          </Section>
        </div>
      )}
    </ResourceView>
  );
}
