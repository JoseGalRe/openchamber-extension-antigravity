import { createMemo, createSignal, For, onCleanup, Show, useContext } from 'solid-js';

import { Button } from 'frames/components/button/button.tsx';
import { Card } from 'frames/components/card/card.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { Outcome } from 'frames/components/outcome/outcome.tsx';
import { ResourceView } from 'frames/components/resource-view/resource-view.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { Select } from 'frames/components/select/select.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { TextLinks } from 'frames/components/text-links/text-links.tsx';
import { MAINTENANCE_COMPLETED, MAINTENANCE_FAILED } from 'frames/locale/locale.messages.ts';
import { Locale } from 'frames/locale/locale.ts';

import type {
  AreaFeedback,
  MaintenanceArea,
  MaintenanceConfirm,
  MaintenanceTabProps,
  PreviewKind,
  PreviewListProps,
} from './maintenance.types.ts';
import type { CommandActionResult, ConversationsPreview } from 'agy/commands/commands.types.ts';
import type { CleanPreviewOptions, ServiceResult } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';
import type { Translator } from 'openchamber/i18n/i18n.types.ts';
import type { JSX } from '@solidjs/web';
import type { Setter } from 'solid-js';

const PAGE_SIZE = 5;

/**
 * Matched conversations a preview lists before `and N more`.
 */
const PREVIEW_SHOWN = 5;

const LOADING = { status: 'loading' } as const;

const AGE_DAYS = [7, 14, 30, 90] as const;

const SIZE_OPTIONS = [
  { id: '10MB', label: '10 MB' },
  { id: '50MB', label: '50 MB' },
  { id: '100MB', label: '100 MB' },
  { id: '1GB', label: '1 GB' },
] as const;

/**
 * A count of newest conversations to keep: up to four digits, empty for none.
 */
const KEEP_PATTERN = /^\d{0,4}$/u;

function conversationTitle(title: string, t: Translator): string {
  return title || t('maintenance.untitled');
}

function countLabel(count: number, noun: 'backup' | 'conversation', t: Translator): string {
  const word = noun === 'backup'
    ? (count === 1 ? t('maintenance.count.backup') : t('maintenance.count.backups'))
    : (count === 1 ? t('maintenance.count.conversation') : t('maintenance.count.conversations'));

  return `${count} ${word}`;
}

/**
 * The conversations a preview matched: their count and size, the first ten, and how many more.
 *
 * @param props Preview and the text shown when nothing matched.
 *
 * @returns Rendered preview list.
 */
function PreviewList(props: PreviewListProps): JSX.Element {
  const { t } = useContext(Locale);

  return (
    <Show fallback={<p class="empty-state">{props.emptyText}</p>} when={props.preview.items.length > 0}>
      <p class="outcome num">
        <strong>{countLabel(props.preview.count, 'conversation', t)}</strong>

        {`, ${props.preview.totalSize}`}
      </p>

      <ul class="preview-list">
        <For each={props.preview.items.slice(0, PREVIEW_SHOWN)}>
          {(item) => (
            <li class="preview-item">
              <span class="truncate conversation-title"><TextLinks text={conversationTitle(item.title, t)} /></span>

              <span class="num muted conversation-meta">{`${item.size} · ${item.modified}`}</span>
            </li>
          )}
        </For>
      </ul>

      <Show when={props.preview.items.length > PREVIEW_SHOWN}>
        <p class="outcome muted">{t('maintenance.preview-more', { count: props.preview.items.length - PREVIEW_SHOWN })}</p>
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
  const { notify, t } = useContext(Locale);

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

    return t('maintenance.page-range', {
      end,
      page: currentPage(),
      pages: totalPages(),
      start: pageStart() + 1,
      total,
    });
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

    notify(result.value.ok ? MAINTENANCE_COMPLETED : MAINTENANCE_FAILED);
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
              label={t('maintenance.saved.sort')}
              onChange={(value) => {
                setPage(1);
                props.onChangeSort(value === 'age' ? 'age' : 'size');
              }}
              options={[
                { id: 'size', label: t('maintenance.saved.largest-first') },
                { id: 'age', label: t('maintenance.saved.oldest-first') },
              ]}
              value={props.sort}
            />
          </div>
        )}
        id="maintenance.saved"
        title={t('maintenance.saved.title')}
        wide={true}>
        <ResourceView errorTitle={t('maintenance.saved.unavailable')} lines={4} resource={props.conversations}>
          {(conversations) => (
            <Card>
              <span class="num">
                <strong>{conversations().totalCount}</strong>

                {` ${t('maintenance.count.conversations')} · `}

                <strong>{conversations().totalSize}</strong>
              </span>

              <Outcome feedback={feedbackIn('list')} />

              <Show
                fallback={<p class="empty-state">{t('maintenance.saved.empty')}</p>}
                when={conversations().items.length > 0}>
                <div class="item-list">
                  <For each={pagedItems()} keyed={(item) => item.id}>
                    {(item) => (
                      <div class="item-row conversation-row">
                        <div class="row">
                          <strong class="truncate conversation-title">
                            <TextLinks text={conversationTitle(item().title, t)} />
                          </strong>

                          <span class="num muted conversation-meta">{item().size}</span>
                        </div>

                        <div class="row">
                          <span class="muted mono conversation-meta">{`${item().modified} · ${item().status}`}</span>

                          <div class="row-start">
                            <Button
                              ariaLabel={`${t('maintenance.compact')} ${conversationTitle(item().title, t)}`}
                              disabled={isBusy()}
                              label={t('maintenance.compact')}
                              onClick={() => void runAction('list', props.api.compactConversations({ ids: [item().id] }))}
                              size="sm"
                              variant="outline"
                            />

                            <Button
                              ariaLabel={`${t('maintenance.delete')} ${conversationTitle(item().title, t)}`}
                              disabled={isBusy()}
                              label={t('maintenance.delete')}
                              onClick={() => setConfirming(`delete:${item().id}`)}
                              size="sm"
                              variant="destructive"
                            />
                          </div>
                        </div>

                        <Show when={confirming() === `delete:${item().id}`}>
                          <ConfirmRow
                            busy={isBusy()}
                            confirmLabel={t('maintenance.delete')}
                            message={`${t('maintenance.delete')} "${conversationTitle(item().title, t)}" (${item().size})?`}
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
                        label={t('maintenance.previous')}
                        onClick={() => setPage(currentPage() - 1)}
                        size="sm"
                        variant="outline"
                      />

                      <Button
                        disabled={currentPage() >= totalPages()}
                        label={t('maintenance.next')}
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

      <Section id="maintenance.cleanup" title={t('maintenance.cleanup.title')}>
        <Card>
          <div class="filter-grid">
            <Select
              label={t('maintenance.cleanup.older-than')}
              onChange={(value) => {
                setAge(value);
                clearPreview('clean');
              }}
              options={[
                { id: 'any', label: t('maintenance.cleanup.any-age') },
                ...AGE_DAYS.map((count) => ({ id: `${count}d`, label: t('maintenance.cleanup.days', { count }) })),
              ]}
              value={age()}
            />

            <Select
              label={t('maintenance.cleanup.minimum-size')}
              onChange={(value) => {
                setMinSize(value);
                clearPreview('clean');
              }}
              options={[{ id: 'any', label: t('maintenance.cleanup.any-size') }, ...SIZE_OPTIONS]}
              value={minSize()}
            />

            <TextField
              error={isKeepValid() ? '' : t('maintenance.cleanup.invalid-count')}
              inputMode="numeric"
              label={t('maintenance.cleanup.keep-newest')}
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
              label={t('maintenance.preview')}
              onClick={() => void loadPreview('clean', props.api.previewClean(cleanOptions()))}
              size="sm"
              variant="outline"
            />
          </div>

          <Show when={cleanPreview()}>
            {(state) => (
              <ResourceView errorTitle={t('maintenance.preview-failed')} lines={3} resource={state()}>
                {(preview) => (
                  <>
                    <PreviewList emptyText={t('maintenance.cleanup.no-matches')} preview={preview()} />

                    <Show when={preview().items.length > 0}>
                      <div class="row-start">
                        <Button
                          disabled={isBusy()}
                          label={`${t('maintenance.delete')} ${countLabel(preview().items.length, 'conversation', t)}`}
                          onClick={() => setConfirming('clean')}
                          size="sm"
                          variant="destructive"
                        />
                      </div>
                    </Show>

                    <Show when={confirming() === 'clean'}>
                      <ConfirmRow
                        busy={isBusy()}
                        confirmLabel={t('maintenance.delete')}
                        message={
                          `${t('maintenance.cleanup.delete-permanently')} ${countLabel(preview().items.length, 'conversation', t)} (${preview().totalSize})?`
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

      <Section id="maintenance.compact" title={t('maintenance.compact')}>
        <Card>
          <p class="outcome muted">
            {t('maintenance.compaction.description')}
          </p>

          <div class="row-start">
            <Button
              disabled={isBusy() || compactPreview()?.status === 'loading'}
              label={t('maintenance.compaction.preview')}
              onClick={() => void loadPreview('compact', props.api.previewCompact({}))}
              size="sm"
              variant="outline"
            />
          </div>

          <Show when={compactPreview()}>
            {(state) => (
              <ResourceView errorTitle={t('maintenance.preview-failed')} lines={3} resource={state()}>
                {(preview) => (
                  <>
                    <PreviewList emptyText={t('maintenance.compaction.empty')} preview={preview()} />

                    <Show when={preview().items.length > 0}>
                      <div class="row-start">
                        <Button
                          disabled={isBusy()}
                          label={`${t('maintenance.compact')} ${countLabel(preview().items.length, 'conversation', t)}`}
                          onClick={() => setConfirming('compact')}
                          size="sm"
                          variant="default"
                        />
                      </div>
                    </Show>

                    <Show when={confirming() === 'compact'}>
                      <ConfirmRow
                        busy={isBusy()}
                        confirmLabel={t('maintenance.compact')}
                        confirmVariant="default"
                        message={
                          `${t('maintenance.compact')} ${countLabel(preview().items.length, 'conversation', t)} (${preview().totalSize})? ${t('maintenance.compaction.originals')}`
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

      <Section id="maintenance.backups" title={t('maintenance.backups.title')} wide={true}>
        <ResourceView errorTitle={t('maintenance.backups.unavailable')} lines={3} resource={props.backups}>
          {(backups) => (
            <Card>
              <Show fallback={<p class="empty-state">{t('maintenance.backups.empty')}</p>} when={backups().items.length > 0}>
                <div class="row">
                  <span class="num">
                    <strong>{countLabel(backups().count, 'backup', t)}</strong>

                    {` · ${backups().totalSize}`}
                  </span>

                  <Button
                    disabled={isBusy()}
                    label={t('maintenance.backups.delete-all')}
                    onClick={() => setConfirming('delete-backups')}
                    size="sm"
                    variant="destructive"
                  />
                </div>

                <Show when={confirming() === 'delete-backups'}>
                  <ConfirmRow
                    busy={isBusy()}
                    confirmLabel={t('maintenance.delete')}
                    message={
                      `${t('maintenance.delete')} ${countLabel(backups().count, 'backup', t)} (${backups().totalSize})? ${t('maintenance.backups.warning')}`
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
                          <strong class="truncate conversation-title">
                            <TextLinks text={conversationTitle(item().title, t)} />
                          </strong>

                          <span class="num muted conversation-meta">{item().size}</span>
                        </div>

                        <div class="row">
                          <span class="muted mono conversation-meta">{item().modified}</span>

                          <Button
                            ariaLabel={`${t('maintenance.backups.restore')} ${conversationTitle(item().title, t)}`}
                            disabled={isBusy()}
                            label={t('maintenance.backups.restore')}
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
