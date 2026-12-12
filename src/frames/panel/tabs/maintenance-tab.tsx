import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';

import {
  Button,
  Card,
  ConfirmRow,
  Outcome,
  ResourceView,
  Section,
  Select,
  TextField,
} from '../../ui/ui.tsx';

import type { CommandActionResult, ConversationsPreview } from '../../../agy/commands/commands.types.ts';
import type { CleanPreviewOptions, ServiceResult } from '../../service-client/service-client.types.ts';
import type { ActionFeedback, ResourceState } from '../../ui/ui.types.ts';
import type {
  AreaFeedback,
  MaintenanceArea,
  MaintenanceConfirm,
  MaintenanceTabProps,
  PreviewKind,
  PreviewListProps,
} from '../panel.types.ts';
import type { JSX } from '@solidjs/web';
import type { Setter } from 'solid-js';

const PAGE_SIZE = 5;

/**
 * Matched conversations a preview lists before `and N more`.
 */
const PREVIEW_SHOWN = 5;

const LOADING = { status: 'loading' } as const;

const AGE_OPTIONS = [
  { id: 'any', label: 'Any age' },
  { id: '7d', label: '7 days' },
  { id: '14d', label: '14 days' },
  { id: '30d', label: '30 days' },
  { id: '90d', label: '90 days' },
] as const;

const SIZE_OPTIONS = [
  { id: 'any', label: 'Any size' },
  { id: '10MB', label: '10 MB' },
  { id: '50MB', label: '50 MB' },
  { id: '100MB', label: '100 MB' },
  { id: '1GB', label: '1 GB' },
] as const;

/**
 * A count of newest conversations to keep: up to four digits, empty for none.
 */
const KEEP_PATTERN = /^\d{0,4}$/u;

function countLabel(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * The conversations a preview matched: their count and size, the first ten, and how many more.
 *
 * @param props Preview and the text shown when nothing matched.
 *
 * @returns Rendered preview list.
 */
function PreviewList(props: PreviewListProps): JSX.Element {
  return (
    <Show fallback={<p class="empty-state">{props.emptyText}</p>} when={props.preview.items.length > 0}>
      <p class="outcome num">
        <strong>{countLabel(props.preview.count, 'conversation')}</strong>

        {`, ${props.preview.totalSize}`}
      </p>

      <ul class="preview-list">
        <For each={props.preview.items.slice(0, PREVIEW_SHOWN)}>
          {(item) => (
            <li class="preview-item">
              <span class="truncate conversation-title">{item.title}</span>

              <span class="num muted conversation-meta">{`${item.size} · ${item.modified}`}</span>
            </li>
          )}
        </For>
      </ul>

      <Show when={props.preview.items.length > PREVIEW_SHOWN}>
        <p class="outcome muted">{`and ${props.preview.items.length - PREVIEW_SHOWN} more`}</p>
      </Show>
    </Show>
  );
}

/**
 * Maintenance tab: saved `agy` conversations (list, clean with a preview, compact with a preview) and the pre-compact
 * backups.
 *
 * @param props Conversations, backups, and callbacks.
 *
 * @returns Rendered Maintenance workspace.
 */
export function MaintenanceTab(props: MaintenanceTabProps): JSX.Element {
  const [isBusy, setBusy] = createSignal(false);
  const [page, setPage] = createSignal(1);
  const [confirming, setConfirming] = createSignal<MaintenanceConfirm | null>(null);
  const [feedback, setFeedback] = createSignal<AreaFeedback | null>(null);
  const [age, setAge] = createSignal('any');
  const [minSize, setMinSize] = createSignal('any');
  const [keepText, setKeepText] = createSignal('0');
  const [cleanPreview, setCleanPreview] = createSignal<null | ResourceState<ConversationsPreview>>(null);
  const [compactPreview, setCompactPreview] = createSignal<null | ResourceState<ConversationsPreview>>(null);

  const previewSetters: Readonly<Record<PreviewKind, Setter<null | ResourceState<ConversationsPreview>>>> = {
    clean: setCleanPreview,
    compact: setCompactPreview,
  };

  // A preview drops an answer to an older request: a filter changed, or a newer preview started meanwhile.
  const previewSequences: Record<PreviewKind, number> = { clean: 0, compact: 0 };

  let isDisposed = false;

  onCleanup(() => {
    isDisposed = true;
  });

  const totalPages = createMemo(() => Math.max(1, Math.ceil((props.conversations.value?.items.length ?? 0) / PAGE_SIZE)));
  const currentPage = createMemo(() => Math.min(page(), totalPages()));
  const pageStart = createMemo(() => (currentPage() - 1) * PAGE_SIZE);
  const pagedItems = createMemo(() => props.conversations.value?.items.slice(pageStart(), pageStart() + PAGE_SIZE) ?? []);
  const isKeepValid = createMemo(() => KEEP_PATTERN.test(keepText().trim()));

  const cleanOptions = createMemo((): CleanPreviewOptions => {
    const keep = isKeepValid() ? Number(keepText().trim()) : 0;

    return {
      ...(keep > 0 && { keepRecent: keep }),
      ...(minSize() !== 'any' && { minSize: minSize() }),
      ...(age() !== 'any' && { olderThan: age() }),
    };
  });

  const canPreviewClean = createMemo(() => isKeepValid() && Object.keys(cleanOptions()).length > 0);

  function rangeLabel(total: number): string {
    const end = Math.min(currentPage() * PAGE_SIZE, total);

    return `${pageStart() + 1}–${end} of ${total} · Page ${currentPage()} / ${totalPages()}`;
  }

  function feedbackIn(area: MaintenanceArea): ActionFeedback | null {
    const current = feedback();

    return current?.area === area ? current.feedback : null;
  }

  function clearPreview(kind: PreviewKind): void {
    previewSequences[kind] += 1;
    previewSetters[kind](null);

    if (confirming() === kind) {
      setConfirming(null);
    }
  }

  async function loadPreview(kind: PreviewKind, reading: Promise<ServiceResult<ConversationsPreview>>): Promise<void> {
    clearPreview(kind);
    setFeedback(null);
    previewSetters[kind](LOADING);

    const ticket = previewSequences[kind];
    const result = await reading;

    if (isDisposed || ticket !== previewSequences[kind]) {
      return;
    }

    previewSetters[kind](result.ok ? { status: 'ready', value: result.value } : { error: result.message, status: 'error' });
  }

  async function runAction(area: MaintenanceArea, running: Promise<ServiceResult<CommandActionResult>>): Promise<void> {
    setBusy(true);
    setFeedback(null);

    const result = await running;

    if (isDisposed) {
      return;
    }

    setBusy(false);
    setConfirming(null);

    if (!result.ok) {
      setFeedback({ area, feedback: { ok: false, text: result.message } });

      return;
    }

    setFeedback({ area, feedback: { ok: result.value.ok, text: result.value.message } });

    // Any change to the conversations makes both previews stale: they listed what was on disk before it.
    clearPreview('clean');
    clearPreview('compact');

    await props.onRefresh();
  }

  return (
    <div class="tab-grid">
      <Section
        action={(
          <div class="label-hidden">
            <Select
              label="Sort conversations"
              onChange={(value) => {
                setPage(1);
                props.onChangeSort(value === 'age' ? 'age' : 'size');
              }}
              options={[
                { id: 'size', label: 'Largest first' },
                { id: 'age', label: 'Oldest first' },
              ]}
              value={props.sort}
            />
          </div>
        )}
        title="Saved Conversations"
        wide={true}>
        <ResourceView errorTitle="Conversations unavailable" lines={4} resource={props.conversations}>
          {(conversations) => (
            <Card>
              <span class="num">
                <strong>{conversations().totalCount}</strong>

                {' conversations · '}

                <strong>{conversations().totalSize}</strong>
              </span>

              <Outcome feedback={feedbackIn('list')} />

              <Show
                fallback={<p class="empty-state">No saved agy conversations on disk.</p>}
                when={conversations().items.length > 0}>
                <div class="item-list">
                  <For each={pagedItems()} keyed={(item) => item.id}>
                    {(item) => (
                      <div class="item-row conversation-row">
                        <div class="row">
                          <strong class="truncate conversation-title">{item().title}</strong>

                          <span class="num muted conversation-meta">{item().size}</span>
                        </div>

                        <div class="row">
                          <span class="muted mono conversation-meta">{`${item().modified} · ${item().status}`}</span>

                          <div class="row-start">
                            <Button
                              ariaLabel={`Compact ${item().title}`}
                              disabled={isBusy()}
                              label="Compact"
                              onClick={() => void runAction('list', props.api.compactConversations({ ids: [item().id] }))}
                              size="sm"
                              variant="outline"
                            />

                            <Button
                              ariaLabel={`Delete ${item().title}`}
                              disabled={isBusy()}
                              label="Delete"
                              onClick={() => setConfirming(`delete:${item().id}`)}
                              size="sm"
                              variant="destructive"
                            />
                          </div>
                        </div>

                        <Show when={confirming() === `delete:${item().id}`}>
                          <ConfirmRow
                            busy={isBusy()}
                            confirmLabel="Delete"
                            message={`Delete "${item().title}" (${item().size})?`}
                            onCancel={() => setConfirming(null)}
                            onConfirm={() => void runAction('list', props.api.cleanConversations({ ids: [item().id] }))}
                          />
                        </Show>
                      </div>
                    )}
                  </For>
                </div>

                <Show when={totalPages() > 1}>
                  <div class="row">
                    <span class="num muted">{rangeLabel(conversations().items.length)}</span>

                    <div class="row-start">
                      <Button
                        disabled={currentPage() <= 1}
                        label="Previous"
                        onClick={() => setPage(currentPage() - 1)}
                        size="sm"
                        variant="outline"
                      />

                      <Button
                        disabled={currentPage() >= totalPages()}
                        label="Next"
                        onClick={() => setPage(currentPage() + 1)}
                        size="sm"
                        variant="outline"
                      />
                    </div>
                  </div>
                </Show>
              </Show>
            </Card>
          )}
        </ResourceView>
      </Section>

      <Section title="Clean Up">
        <Card>
          <div class="filter-grid">
            <Select
              label="Older than"
              onChange={(value) => {
                setAge(value);
                clearPreview('clean');
              }}
              options={[...AGE_OPTIONS]}
              value={age()}
            />

            <Select
              label="Minimum size"
              onChange={(value) => {
                setMinSize(value);
                clearPreview('clean');
              }}
              options={[...SIZE_OPTIONS]}
              value={minSize()}
            />

            <TextField
              error={isKeepValid() ? '' : 'Enter a whole number.'}
              inputMode="numeric"
              label="Keep newest (0 for none)"
              maxLength={4}
              onChange={(value) => {
                setKeepText(value);
                clearPreview('clean');
              }}
              value={keepText()}
            />
          </div>

          <div class="row-start">
            <Button
              disabled={isBusy() || !canPreviewClean() || cleanPreview()?.status === 'loading'}
              label="Preview"
              onClick={() => void loadPreview('clean', props.api.previewClean(cleanOptions()))}
              size="sm"
              variant="outline"
            />
          </div>

          <Show when={cleanPreview()}>
            {(state) => (
              <ResourceView errorTitle="Preview failed" lines={3} resource={state()}>
                {(preview) => (
                  <>
                    <PreviewList emptyText="No conversations match these filters." preview={preview()} />

                    <Show when={preview().items.length > 0}>
                      <div class="row-start">
                        <Button
                          disabled={isBusy()}
                          label={`Delete ${countLabel(preview().items.length, 'conversation')}`}
                          onClick={() => setConfirming('clean')}
                          size="sm"
                          variant="destructive"
                        />
                      </div>
                    </Show>

                    <Show when={confirming() === 'clean'}>
                      <ConfirmRow
                        busy={isBusy()}
                        confirmLabel="Delete"
                        message={
                          `Permanently delete ${countLabel(preview().items.length, 'conversation')} (${preview().totalSize})?`
                        }
                        onCancel={() => setConfirming(null)}
                        onConfirm={() => {
                          const ids = preview().items.map((item) => item.id);

                          void runAction('clean', props.api.cleanConversations({ ids }));
                        }}
                      />
                    </Show>
                  </>
                )}
              </ResourceView>
            )}
          </Show>

          <Outcome feedback={feedbackIn('clean')} />
        </Card>
      </Section>

      <Section title="Compact">
        <Card>
          <p class="outcome muted">
            Compaction shrinks idle conversations. agy keeps each original as a backup you can restore.
          </p>

          <div class="row-start">
            <Button
              disabled={isBusy() || compactPreview()?.status === 'loading'}
              label="Preview compaction"
              onClick={() => void loadPreview('compact', props.api.previewCompact({}))}
              size="sm"
              variant="outline"
            />
          </div>

          <Show when={compactPreview()}>
            {(state) => (
              <ResourceView errorTitle="Preview failed" lines={3} resource={state()}>
                {(preview) => (
                  <>
                    <PreviewList emptyText="No idle conversations to compact." preview={preview()} />

                    <Show when={preview().items.length > 0}>
                      <div class="row-start">
                        <Button
                          disabled={isBusy()}
                          label={`Compact ${countLabel(preview().items.length, 'conversation')}`}
                          onClick={() => setConfirming('compact')}
                          size="sm"
                          variant="default"
                        />
                      </div>
                    </Show>

                    <Show when={confirming() === 'compact'}>
                      <ConfirmRow
                        busy={isBusy()}
                        confirmLabel="Compact"
                        confirmVariant="default"
                        message={
                          `Compact ${countLabel(preview().items.length, 'conversation')} (${preview().totalSize})? `
                          + 'The originals are kept as backups.'
                        }
                        onCancel={() => setConfirming(null)}
                        onConfirm={() => {
                          const ids = preview().items.map((item) => item.id);

                          void runAction('compact', props.api.compactConversations({ ids }));
                        }}
                      />
                    </Show>
                  </>
                )}
              </ResourceView>
            )}
          </Show>

          <Outcome feedback={feedbackIn('compact')} />
        </Card>
      </Section>

      <Section title="Pre-compact Backups" wide={true}>
        <ResourceView errorTitle="Backups unavailable" lines={3} resource={props.backups}>
          {(backups) => (
            <Card>
              <Show fallback={<p class="empty-state">No pre-compact backups.</p>} when={backups().items.length > 0}>
                <div class="row">
                  <span class="num">
                    <strong>{countLabel(backups().count, 'backup')}</strong>

                    {` · ${backups().totalSize}`}
                  </span>

                  <Button
                    disabled={isBusy()}
                    label="Delete all backups"
                    onClick={() => setConfirming('delete-backups')}
                    size="sm"
                    variant="destructive"
                  />
                </div>

                <Show when={confirming() === 'delete-backups'}>
                  <ConfirmRow
                    busy={isBusy()}
                    confirmLabel="Delete"
                    message={
                      `Delete ${countLabel(backups().count, 'backup')} (${backups().totalSize})? `
                      + 'The compacted conversations stay, but can no longer be restored.'
                    }
                    onCancel={() => setConfirming(null)}
                    onConfirm={() => void runAction('backups', props.api.deleteBackups())}
                  />
                </Show>

                <div class="item-list">
                  <For each={backups().items} keyed={(item) => item.id}>
                    {(item) => (
                      <div class="item-row conversation-row">
                        <div class="row">
                          <strong class="truncate conversation-title">{item().title}</strong>

                          <span class="num muted conversation-meta">{item().size}</span>
                        </div>

                        <div class="row">
                          <span class="muted mono conversation-meta">{item().modified}</span>

                          <Button
                            ariaLabel={`Restore ${item().title}`}
                            disabled={isBusy()}
                            label="Restore"
                            onClick={() => void runAction('backups', props.api.undoCompact([item().id]))}
                            size="sm"
                            variant="outline"
                          />
                        </div>
                      </div>
                    )}
                  </For>
                </div>
              </Show>

              <Outcome feedback={feedbackIn('backups')} />
            </Card>
          )}
        </ResourceView>
      </Section>
    </div>
  );
}
