import { createSignal, For, Show } from 'solid-js';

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
  const [isUpdating, setUpdating] = createSignal(false);
  const [isConfirmingUpdate, setConfirmingUpdate] = createSignal(false);
  const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);

  async function handleUpdate(): Promise<void> {
    setUpdating(true);
    setFeedback(null);

    const result = await props.api.runUpdate();

    setUpdating(false);
    setConfirmingUpdate(false);

    if (!result.ok) {
      setFeedback({ ok: false, text: result.message });

      return;
    }

    setFeedback({ ok: result.value.ok, text: result.value.message });
    await props.onRefresh();
  }

  return (
    <ResourceView errorTitle="Diagnostics unavailable" lines={4} resource={props.diagnostics}>
      {(diag) => (
        <div class="tab-grid">
          <Section title="Environment & Versions">
            <Show when={diag().globalPlugin.hasDuplicate}>
              <Banner
                body={`A separate Antigravity plugin was found at ${diag().globalPlugin.location ?? 'OpenCode global config'}. OpenCode loads global copies before this extension's bundled plugin.`}
                title="Duplicate OpenCode plugin detected"
                tone="warning"
              />
            </Show>

            <Card>
              <div class="field-list">
                <FieldRow label="agy binary" mono={true} value={diag().binaryPath ?? 'Not found'} />

                <FieldRow label="agy version" mono={true} value={diag().agyVersion ?? 'Unavailable'} />

                <FieldRow label="Extension version" mono={true} value={diag().extensionVersion} />

                <FieldRow label="Bundled ACP plugin" mono={true} value={diag().bundledPluginVersion} />
              </div>

              <div class="row-start">
                <Button
                  disabled={isUpdating() || !diag().installed}
                  label={isUpdating() ? 'Updating agy…' : 'Update agy'}
                  onClick={() => setConfirmingUpdate(true)}
                  size="sm"
                  variant="outline"
                />
              </div>

              <Show when={isConfirmingUpdate()}>
                <ConfirmRow
                  busy={isUpdating()}
                  confirmLabel="Update"
                  message="Run agy update? It downloads and installs the latest agy release now."
                  onCancel={() => setConfirmingUpdate(false)}
                  onConfirm={() => void handleUpdate()}
                />
              </Show>

              <Outcome feedback={feedback()} />
            </Card>
          </Section>

          <Section title="Latest agy Release Notes">
            <Card>
              <Show
                fallback={<p class="empty-state">Release notes are unavailable while agy is not installed.</p>}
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
