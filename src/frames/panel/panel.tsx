import { createSignal, Match, onCleanup, onSettled, Switch, untrack } from 'solid-js';

import { COPIED, COPY_FAILED, OPEN_FAILED, OPEN_REFUSED } from '../locale/locale.messages.ts';
import { createLocale, Locale } from '../locale/locale.ts';
import { createAntigravityApi, isHttpsUrl } from '../service-client/service-client.ts';
import { IconButton, RefreshIcon, Tabs } from '../ui/ui.tsx';

import { AccountTab } from './tabs/account-tab.tsx';
import { DiagnosticsTab } from './tabs/diagnostics-tab.tsx';
import { MaintenanceTab } from './tabs/maintenance-tab.tsx';
import { ToolsTab } from './tabs/tools-tab.tsx';

import type {
  AccountSnapshot,
  ConversationsPreview,
  ConversationsSnapshot,
  DiagnosticsSnapshot,
  McpServerItem,
  ModelItem,
  PluginItem,
  RemoteControlStatus,
} from '../../agy/commands/commands.types.ts';
import type { ServiceResult } from '../service-client/service-client.types.ts';
import type { ActionFeedback, ResourceState } from '../ui/ui.types.ts';
import type { ConversationSort, PanelProps, PanelResourceKey, PanelTabId } from './panel.types.ts';
import type { JSX } from '@solidjs/web';
import type { Accessor, Setter } from 'solid-js';

const LOADING = { status: 'loading' } as const;

function tabOf(id: string): PanelTabId {
  switch (id) {
    case 'diagnostics':
    case 'maintenance':
    case 'tools': {
      return id;
    }

    default: {
      return 'account';
    }
  }
}

/**
 * Antigravity Panel rendered in OpenChamber's rail, full page, and mobile drawer.
 *
 * @param props Panel host bridge.
 *
 * @returns Rendered Panel shell and active workspace tab.
 */
export function Panel(props: PanelProps): JSX.Element {
  const host = untrack(() => props.host);
  const api = createAntigravityApi(host);
  const locale = createLocale(host);

  const { t } = locale;

  const sequences: Record<PanelResourceKey, number> = {
    account: 0,
    backups: 0,
    conversations: 0,
    diagnostics: 0,
    mcpServers: 0,
    models: 0,
    plugins: 0,
    remoteControl: 0,
  };

  let isDisposed = false;

  const [activeTab, setActiveTab] = createSignal<PanelTabId>('account');
  const [inFlight, setInFlight] = createSignal(0);
  const [conversationSort, setConversationSort] = createSignal<ConversationSort>('size');

  const [account, setAccount] = createSignal<ResourceState<AccountSnapshot>>(LOADING);
  const [conversations, setConversations] = createSignal<ResourceState<ConversationsSnapshot>>(LOADING);
  const [backups, setBackups] = createSignal<ResourceState<ConversationsPreview>>(LOADING);
  const [remoteControl, setRemoteControl] = createSignal<ResourceState<RemoteControlStatus>>(LOADING);
  const [mcpServers, setMcpServers] = createSignal<ResourceState<readonly McpServerItem[]>>(LOADING);
  const [plugins, setPlugins] = createSignal<ResourceState<readonly PluginItem[]>>(LOADING);
  const [models, setModels] = createSignal<ResourceState<readonly ModelItem[]>>(LOADING);
  const [diagnostics, setDiagnostics] = createSignal<ResourceState<DiagnosticsSnapshot>>(LOADING);

  function markDisposed(): void {
    isDisposed = true;
    api.dispose();
  }

  onCleanup(markDisposed);

  // Each resource keeps a request sequence: only the answer to its latest request is applied, so an older answer
  // that arrives last (a slow read, a sort changed meanwhile) cannot overwrite a newer one.
  async function load<T extends object>(
    key: PanelResourceKey,
    state: readonly [Accessor<ResourceState<T>>, Setter<ResourceState<T>>],
    read: () => Promise<ServiceResult<T>>,
  ): Promise<void> {
    sequences[key] += 1;

    const ticket = sequences[key];
    const result = await read();

    if (isDisposed || ticket !== sequences[key]) {
      return;
    }

    const [current, setCurrent] = state;

    if (result.ok) {
      setCurrent({ status: 'ready', value: result.value });

      return;
    }

    const previous = untrack(current).value;

    setCurrent({ error: result.message, status: 'error', ...(previous !== undefined && { value: previous }) });
  }

  function loadConversations(sort: ConversationSort, isFresh: boolean): Promise<void> {
    return load('conversations', [conversations, setConversations], () => api.listConversations(sort, 0, isFresh));
  }

  function loadAccount(isFresh: boolean): Promise<void> {
    return load('account', [account, setAccount], () => api.getAccount(isFresh));
  }

  function loadRemoteControl(isFresh: boolean): Promise<void> {
    return load('remoteControl', [remoteControl, setRemoteControl], () => api.getRemoteControl(isFresh));
  }

  function loadDiagnostics(isFresh: boolean): Promise<void> {
    return load('diagnostics', [diagnostics, setDiagnostics], () => api.getDiagnostics(isFresh));
  }

  async function loadMaintenance(isFresh: boolean): Promise<void> {
    await Promise.all([
      loadConversations(untrack(conversationSort), isFresh),
      load('backups', [backups, setBackups], () => api.listBackups(isFresh)),
    ]);
  }

  async function loadTools(isFresh: boolean): Promise<void> {
    await Promise.all([
      load('mcpServers', [mcpServers, setMcpServers], () => api.listMcpServers(isFresh)),
      load('plugins', [plugins, setPlugins], () => api.listPlugins(isFresh)),
      load('models', [models, setModels], () => api.listModels(isFresh)),
    ]);
  }

  async function loadAccountAndRemoteControl(isFresh: boolean): Promise<void> {
    await Promise.all([loadAccount(isFresh), loadRemoteControl(isFresh)]);
  }

  const tabLoaders: Readonly<Record<PanelTabId, (isFresh: boolean) => Promise<void>>> = {
    account: loadAccountAndRemoteControl,
    diagnostics: loadDiagnostics,
    maintenance: loadMaintenance,
    tools: loadTools,
  };

  function settleRefresh(): void {
    if (!isDisposed) {
      setInFlight((count) => count - 1);
    }
  }

  // Counted rather than a flag: the spinner stops when the last refresh in flight ends, not the first.
  async function track(loading: Promise<void>): Promise<void> {
    setInFlight((count) => count + 1);

    try {
      await loading;
    } finally {
      settleRefresh();
    }
  }

  function refreshTab(tab: PanelTabId, isFresh = false): Promise<void> {
    return track(tabLoaders[tab](isFresh));
  }

  function handleTabChange(nextId: string): void {
    const tab = tabOf(nextId);

    setActiveTab(tab);
    void refreshTab(tab);
  }

  function handleChangeSort(sort: ConversationSort): void {
    setConversationSort(sort);
    void loadConversations(sort, false);
  }

  // Only `https:` links reach the host: a URL from `agy` output or `/credits` could carry any scheme.
  async function handleOpenUrl(url: string): Promise<ActionFeedback | null> {
    if (!isHttpsUrl(url)) {
      return OPEN_REFUSED;
    }

    try {
      await props.host.openUrl(url);

      return null;
    } catch {
      return OPEN_FAILED;
    }
  }

  async function handleCopy(text: string): Promise<ActionFeedback> {
    try {
      await props.host.writeClipboard(text);

      return COPIED;
    } catch {
      return COPY_FAILED;
    }
  }

  onSettled(() => void refreshTab('account'));

  return (
    <Locale value={locale}>
      <div class="panel-shell">
        <header class="panel-header">
          <Tabs
            activeId={activeTab()}
            items={[
              { id: 'account', label: t('tabs.account') },
              { id: 'maintenance', label: t('tabs.maintenance') },
              { id: 'tools', label: t('tabs.tools') },
              { id: 'diagnostics', label: t('tabs.diagnostics') },
            ]}
            onChange={handleTabChange}
          />

          <IconButton
            disabled={inFlight() > 0}
            label={t('common.refresh')}
            onClick={() => void refreshTab(activeTab(), true)}
            turning={inFlight() > 0}>
            <RefreshIcon />
          </IconButton>
        </header>

        <Switch>
          <Match when={activeTab() === 'account'}>
            <AccountTab
              account={account()}
              api={api}
              onCopy={handleCopy}
              onOpenUrl={handleOpenUrl}
              onRefresh={() => track(loadAccount(true))}
              onRefreshRemoteControl={() => track(loadRemoteControl(true))}
              remoteControl={remoteControl()}
            />
          </Match>

          <Match when={activeTab() === 'maintenance'}>
            <MaintenanceTab
              api={api}
              backups={backups()}
              conversations={conversations()}
              onChangeSort={handleChangeSort}
              onRefresh={() => refreshTab('maintenance', true)}
              sort={conversationSort()}
            />
          </Match>

          <Match when={activeTab() === 'tools'}>
            <ToolsTab
              api={api}
              mcpServers={mcpServers()}
              models={models()}
              onRefresh={() => refreshTab('tools', true)}
              plugins={plugins()}
            />
          </Match>

          <Match when={activeTab() === 'diagnostics'}>
            <DiagnosticsTab api={api} diagnostics={diagnostics()} onRefresh={() => refreshTab('diagnostics', true)} />
          </Match>
        </Switch>
      </div>
    </Locale>
  );
}
