import { createSignal } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import {
  chooseOption,
  deferred,
  flush,
  getByLabelText,
  getByRole,
  mountView,
  queryAllByRole,
  typeInto,
} from 'frames/testing/testing.ts';
import { done, makeFailingApi, ready } from 'tests/fixtures/tabs.ts';

import { MaintenanceTab } from './maintenance.tsx';

import type { CommandActionResult, ConversationsPreview } from 'agy/commands/commands.types.ts';
import type { AntigravityApi, ServiceResult } from 'frames/client/client.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

const EMPTY_BACKUPS: ResourceState<ConversationsPreview> = {
  status: 'ready',
  value: { count: 0, items: [], totalSize: '0 B' },
};

/**
 * Renders the Maintenance tab over no saved conversations.
 *
 * @param api Service API the tab calls.
 * @param backups Pre-compact backups resource.
 *
 * @returns The mounted view and the `onRefresh` mock.
 */
function mountMaintenance(api: AntigravityApi, backups: ResourceState<ConversationsPreview> = EMPTY_BACKUPS) {
  const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

  const view = mountView(() => (
    <MaintenanceTab
      api={api}
      backups={backups}
      conversations={ready({ items: [], totalCount: 0, totalSize: '0 B' })}
      onChangeSort={vi.fn<() => void>()}
      onRefresh={onRefresh}
      sort="size"
    />
  ));

  return { ...view, onRefresh };
}

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('MaintenanceTab', () => {
  it('reports failed actions, asks before cleaning, and pages long lists', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const view = mountView(() => (
      <MaintenanceTab
        api={api}
        backups={EMPTY_BACKUPS}
        conversations={ready({
          items: [
            {
              id: '3c59dc04-8c1a-4a6e-9f2e-7d4b1a0c5e92',
              modified: '2026-12-08 16:57',
              size: '2 MB',
              status: 'idle',
              title: 'Thread',
            },
          ],
          totalCount: 1,
          totalSize: '2 MB',
        })}
        onChangeSort={vi.fn<() => void>()}
        onRefresh={onRefresh}
        sort="size"
      />
    ));

    getByRole(view.root, 'button', 'Compact Thread').click();

    await flush();

    expect(api.compactConversations).toHaveBeenCalledWith({ ids: ['3c59dc04-8c1a-4a6e-9f2e-7d4b1a0c5e92'] });
    expect(getByRole(view.root, 'alert', 'Error: compact failed')).toBeTruthy();

    getByRole(view.root, 'button', 'Delete Thread').click();

    await flush();

    getByRole(view.root, 'button', 'Cancel').click();

    await flush();

    expect(api.cleanConversations).not.toHaveBeenCalled();

    getByRole(view.root, 'button', 'Delete Thread').click();

    await flush();

    getByRole(view.root, 'button', 'Delete').click();

    await flush();

    expect(api.cleanConversations).toHaveBeenCalledWith({ ids: ['3c59dc04-8c1a-4a6e-9f2e-7d4b1a0c5e92'] });
    expect(getByRole(view.root, 'alert', 'Error: clean failed')).toBeTruthy();
    expect(onRefresh).not.toHaveBeenCalled();
    expect(queryAllByRole(view.root, 'button', 'Stop daemon')).toHaveLength(0);

    view.dispose();

    const empty = mountView(() => (
      <MaintenanceTab
        api={api}
        backups={EMPTY_BACKUPS}
        conversations={ready({ items: [], totalCount: 0, totalSize: '0 B' })}
        onChangeSort={vi.fn<() => void>()}
        onRefresh={onRefresh}
        sort="age"
      />
    ));

    expect(empty.root.textContent).toContain('No saved agy conversations on disk.');
    expect(empty.root.textContent).not.toContain('Remote Control');

    empty.dispose();

    const [sort, setSort] = createSignal<'age' | 'size'>('size');
    const onChangeSort = vi.fn<(next: 'age' | 'size') => void>(setSort);

    const manyItems = Array.from({ length: 12 }, (_, index) => ({
      id: `0b7d2f1e-5a3c-4e8f-9d61-${String(index + 1).padStart(12, '0')}`,
      modified: '2026-12-08 16:57',
      size: `${index + 1} MB`,
      status: 'idle',
      title: `Conversation #${index + 1}`,
    }));

    const paged = mountView(() => (
      <MaintenanceTab
        api={api}
        backups={EMPTY_BACKUPS}
        conversations={ready({ items: manyItems, totalCount: 12, totalSize: '78 MB' })}
        onChangeSort={onChangeSort}
        onRefresh={onRefresh}
        sort={sort()}
      />
    ));

    expect(paged.root.textContent).toContain('1-5 of 12 · Page 1 / 3');
    expect(queryAllByRole(paged.root, 'button', 'Delete Conversation #9')).toHaveLength(0);

    getByRole(paged.root, 'button', 'Next').click();

    await flush();

    expect(paged.root.textContent).toContain('6-10 of 12 · Page 2 / 3');
    expect(getByRole(paged.root, 'button', 'Delete Conversation #9')).toBeTruthy();

    getByRole(paged.root, 'button', 'Previous').click();

    await flush();

    expect(paged.root.textContent).toContain('1-5 of 12 · Page 1 / 3');

    await chooseOption(paged.root, 'Sort conversations', 'Oldest first');
    await chooseOption(paged.root, 'Sort conversations', 'Largest first');

    expect(onChangeSort.mock.calls).toEqual([['age'], ['size']]);

    paged.dispose();
  });
});

describe('MaintenanceTab previews and backups', () => {
  const MATCHES: ConversationsPreview = {
    count: 12,
    items: Array.from({ length: 12 }, (_, index) => ({
      id: `9a1f3c7e-2b4d-4e6f-8a0b-${String(index + 1).padStart(12, '0')}`,
      modified: '2026-10-01',
      size: '2.0 MB',
      title: `Old thread ${index + 1}`,
    })),
    totalSize: '24.0 MB',
  };

  const NOTHING: ConversationsPreview = { count: 0, items: [], totalSize: '0 B' };

  it('previews a clean from its filters and deletes exactly the previewed conversations', async () => {
    const api = makeFailingApi();
    const first = deferred<ServiceResult<ConversationsPreview>>();

    vi.mocked(api.previewClean)
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce({ ok: true, value: MATCHES })
      .mockResolvedValueOnce({ ok: true, value: MATCHES })
      .mockResolvedValueOnce({ ok: true, value: NOTHING });

    vi.mocked(api.cleanConversations).mockReturnValueOnce(done('Deleted 12 conversations.'));

    const { dispose, onRefresh, root } = mountMaintenance(api);
    const keep = getByLabelText(root, 'Keep newest (0 for none)');

    expect(keep.getAttribute('inputmode')).toBe('numeric');
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(true);

    await typeInto(keep, 'x');
    expect(root.textContent).toContain('Enter a whole number.');
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(true);

    await typeInto(keep, '5');
    expect(root.textContent).not.toContain('Enter a whole number.');
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(false);

    await chooseOption(root, 'Older than', '30 days');
    await chooseOption(root, 'Minimum size', '10 MB');
    getByRole(root, 'button', 'Preview').click();

    await flush();

    expect(api.previewClean).toHaveBeenLastCalledWith({ keepRecent: 5, minSize: '10MB', olderThan: '30d' });
    expect(root.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(getByRole(root, 'button', 'Preview').hasAttribute('disabled')).toBe(true);

    // A filter changed while the preview ran: its late answer is dropped.
    await chooseOption(root, 'Minimum size', 'Any size');
    first.resolve({ ok: true, value: MATCHES });

    await flush();

    expect(root.textContent).not.toContain('12 conversations');

    getByRole(root, 'button', 'Preview').click();

    await flush();

    expect(api.previewClean).toHaveBeenLastCalledWith({ keepRecent: 5, olderThan: '30d' });
    expect(root.textContent).toContain('12 conversations, 24.0 MB');
    expect(root.textContent).toContain('Old thread 5');
    expect(root.textContent).toContain('and 7 more');
    expect(root.textContent).not.toContain('Old thread 11');

    getByRole(root, 'button', 'Delete 12 conversations').click();

    await flush();

    expect(getByRole(root, 'alert').textContent).toContain('Permanently delete 12 conversations (24.0 MB)?');

    // Changing a filter drops the preview and its open question.
    await typeInto(keep, '');
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);
    expect(root.textContent).not.toContain('Old thread 1');

    await typeInto(keep, '5');
    getByRole(root, 'button', 'Preview').click();

    await flush();

    getByRole(root, 'button', 'Delete 12 conversations').click();

    await flush();

    getByRole(root, 'button', 'Cancel').click();

    await flush();

    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    getByRole(root, 'button', 'Delete 12 conversations').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Delete').click();

    await flush();

    expect(api.cleanConversations).toHaveBeenCalledWith({ ids: MATCHES.items.map((item) => item.id) });
    expect(getByRole(root, 'status', 'Done: Deleted 12 conversations.')).toBeTruthy();
    expect(root.textContent).not.toContain('and 2 more');
    expect(onRefresh).toHaveBeenCalledTimes(1);

    getByRole(root, 'button', 'Preview').click();

    await flush();

    expect(root.textContent).toContain('No conversations match these filters.');
    expect(queryAllByRole(root, 'button', 'Delete 0 conversations')).toHaveLength(0);

    getByRole(root, 'button', 'Preview').click();

    await flush();

    expect(root.textContent).toContain('Preview failed');
    expect(root.textContent).toContain('preview clean failed');

    dispose();
  });

  it('previews a compaction and compacts the previewed conversations after confirming', async () => {
    const api = makeFailingApi();

    const idle: ConversationsPreview = {
      count: 1,
      items: [{ id: 'c4ca4238-a0b9-4382-8dcc-509a6f75849b', modified: '2026-11-20', size: '9.0 MB', title: 'Idle thread' }],
      totalSize: '9.0 MB',
    };

    vi.mocked(api.previewCompact)
      .mockResolvedValueOnce({ ok: true, value: NOTHING })
      .mockResolvedValueOnce({ ok: true, value: idle });

    vi.mocked(api.compactConversations).mockReturnValueOnce(done('Compacted 1 conversation.'));

    const { dispose, onRefresh, root } = mountMaintenance(api);

    getByRole(root, 'button', 'Preview compaction').click();

    await flush();

    expect(api.previewCompact).toHaveBeenCalledWith({});
    expect(root.textContent).toContain('No idle conversations to compact.');

    getByRole(root, 'button', 'Preview compaction').click();

    await flush();

    expect(root.textContent).toContain('1 conversation, 9.0 MB');

    getByRole(root, 'button', 'Compact 1 conversation').click();

    await flush();

    expect(getByRole(root, 'alert').textContent)
      .toContain('Compact 1 conversation (9.0 MB)? The originals are kept as backups.');

    getByRole(getByRole(root, 'alert'), 'button', 'Cancel').click();

    await flush();

    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    getByRole(root, 'button', 'Compact 1 conversation').click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', 'Compact').click();

    await flush();

    expect(api.compactConversations).toHaveBeenCalledWith({ ids: ['c4ca4238-a0b9-4382-8dcc-509a6f75849b'] });
    expect(getByRole(root, 'status', 'Done: Compacted 1 conversation.')).toBeTruthy();
    expect(root.textContent).not.toContain('Idle thread');
    expect(onRefresh).toHaveBeenCalledTimes(1);

    getByRole(root, 'button', 'Preview compaction').click();

    await flush();

    expect(root.textContent).toContain('Preview failed');
    expect(root.textContent).toContain('preview compact failed');
    expect(root.textContent).not.toContain('Idle thread');

    dispose();
  });

  it('writes nothing once unmounted while a preview or an action is running', async () => {
    const api = makeFailingApi();
    const reading = deferred<ServiceResult<ConversationsPreview>>();
    const running = deferred<ServiceResult<CommandActionResult>>();

    vi.mocked(api.previewCompact).mockReturnValueOnce(reading.promise);
    vi.mocked(api.undoCompact).mockReturnValueOnce(running.promise);

    const { dispose, onRefresh, root } = mountMaintenance(
      api,
      ready({
        count: 1,
        items: [
          { id: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', modified: '2026-11-02', size: '3.0 MB', title: 'Refactor auth' },
        ],
        totalSize: '3.0 MB',
      }),
    );

    getByRole(root, 'button', 'Preview compaction').click();
    getByRole(root, 'button', 'Restore Refactor auth').click();

    await flush();

    dispose();

    reading.resolve({ ok: true, value: NOTHING });
    running.resolve({ ok: true, value: { message: 'Restored 1 conversation.', ok: true } });

    await flush();

    expect(root.textContent).toBe('');
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('restores one backup, deletes all after confirming, and shows the empty and failed states', async () => {
    const api = makeFailingApi();

    vi.mocked(api.deleteBackups).mockReturnValueOnce(done('Deleted 2 backups.'));

    const backups = ready<ConversationsPreview>({
      count: 2,
      items: [
        { id: '1b4e28ba-2fa1-41d2-883f-0016d3cca427', modified: '2026-11-02', size: '3.0 MB', title: 'Refactor auth' },
        { id: '6ec0bd7f-11c0-43da-975e-2a8ad9ebae0b', modified: '2026-10-28', size: '2.0 MB', title: '(untitled)' },
      ],
      totalSize: '5.0 MB',
    });

    const { dispose, onRefresh, root } = mountMaintenance(api, backups);

    expect(root.textContent).toContain('2 backups · 5.0 MB');

    getByRole(root, 'button', 'Restore Refactor auth').click();

    await flush();

    expect(api.undoCompact).toHaveBeenCalledWith(['1b4e28ba-2fa1-41d2-883f-0016d3cca427']);
    expect(getByRole(root, 'alert', 'Error: undo failed')).toBeTruthy();

    getByRole(root, 'button', 'Delete all backups').click();

    await flush();

    getByRole(root, 'button', 'Cancel').click();

    await flush();

    expect(api.deleteBackups).not.toHaveBeenCalled();

    getByRole(root, 'button', 'Delete all backups').click();

    await flush();

    expect(root.textContent)
      .toContain('Delete 2 backups (5.0 MB)? The compacted conversations stay, but can no longer be restored.');

    getByRole(root, 'button', 'Delete').click();

    await flush();

    expect(api.deleteBackups).toHaveBeenCalledWith();
    expect(getByRole(root, 'status', 'Done: Deleted 2 backups.')).toBeTruthy();
    expect(onRefresh).toHaveBeenCalledTimes(1);

    dispose();

    const empty = mountMaintenance(api);

    expect(empty.root.textContent).toContain('No pre-compact backups.');
    expect(queryAllByRole(empty.root, 'button', 'Delete all backups')).toHaveLength(0);

    empty.dispose();

    const failed = mountMaintenance(api, { error: 'backups down', status: 'error' });

    expect(failed.root.textContent).toContain('Backups unavailable');
    expect(failed.root.textContent).toContain('backups down');

    failed.dispose();
  });
});
