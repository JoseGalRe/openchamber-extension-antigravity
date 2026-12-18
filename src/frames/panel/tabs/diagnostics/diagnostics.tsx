import { createSignal, For, onCleanup, Show, useContext } from 'solid-js';

import { Banner } from 'frames/components/banner/banner.tsx';
import { Button } from 'frames/components/button/button.tsx';
import { Card } from 'frames/components/card/card.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { FieldRow } from 'frames/components/field-row/field-row.tsx';
import { Outcome } from 'frames/components/outcome/outcome.tsx';
import { ResourceView } from 'frames/components/resource-view/resource-view.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { TextLinks } from 'frames/components/text-links/text-links.tsx';
import { UPDATE_COMPLETED, UPDATE_FAILED } from 'frames/locale/locale.messages.ts';
import { Locale } from 'frames/locale/locale.ts';

import type { DiagnosticsTabProps } from './diagnostics.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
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

  function releaseStatus(): string {
    const { status, value } = props.update;

    if (status === 'loading') {
      return t('updates.checking');
    }

    if (status === 'error' || !value?.installed || !value.published) {
      return t('updates.unknown');
    }

    return value.available ? t('updates.published', { published: value.published }) : t('updates.current');
  }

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
          <Section id="diagnostics.updates" title={t('updates.title')}>
            <Card>
              <FieldRow
                label={t('diagnostics.cli-version')}
                mono={true}
                value={props.update.value?.installed ?? diag().agyVersion ?? t('common.unavailable')}
              />

              <span>{releaseStatus()}</span>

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

          <Section id="diagnostics.capabilities" title={t('services.capabilities')}>
            <ResourceView errorTitle={t('services.unavailable')} lines={1} resource={props.services}>
              {(data) => (
                <Card>
                  <FieldRow
                    label={t('services.server')}
                    value={data().server === 'unsupported' ? t('services.unsupported') : t('services.available')}
                  />
                </Card>
              )}
            </ResourceView>
          </Section>

          <Section id="diagnostics.environment" title={t('diagnostics.title')}>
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

                <FieldRow label={t('diagnostics.extension-version')} mono={true} value={diag().extensionVersion} />

                <FieldRow label={t('diagnostics.bundled-plugin')} mono={true} value={diag().bundledPluginVersion} />
              </div>
            </Card>
          </Section>

          <Section id="diagnostics.notes" title={t('diagnostics.release-notes')}>
            <Card>
              <Show
                fallback={<p class="empty-state">{t('diagnostics.notes-unavailable')}</p>}
                when={diag().changelogNotes.length > 0}>
                <ul class="changelog-list">
                  <For each={diag().changelogNotes}>{(note) => <li><TextLinks text={note} /></li>}</For>
                </ul>
              </Show>
            </Card>
          </Section>
        </div>
      )}
    </ResourceView>
  );
}
