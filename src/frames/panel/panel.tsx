import { createMemo, createSignal, Match, onCleanup, onSettled, Show, Switch, untrack, useContext } from 'solid-js';

import { createAntigravityApi, isHttpsUrl } from '../client/client.ts';
import { Button } from '../components/button/button.tsx';
import { IconButton } from '../components/icon-button/icon-button.tsx';
import { RefreshIcon } from '../components/refresh-icon/refresh-icon.tsx';
import { Tabs } from '../components/tabs/tabs.tsx';
import { LinkHost } from '../components/text-links/text-links.tsx';
import { COPIED, COPY_FAILED, OPEN_FAILED, OPEN_REFUSED } from '../locale/locale.messages.ts';
import { createLocale, Locale } from '../locale/locale.ts';
import { createSectionPreferences, Sections } from '../sections/sections.ts';

import { AccountTab } from './tabs/account/account.tsx';
import { DiagnosticsTab } from './tabs/diagnostics/diagnostics.tsx';
import { MaintenanceTab } from './tabs/maintenance/maintenance.tsx';
import { ServicesTab } from './tabs/services/services.tsx';
import { ToolsTab } from './tabs/tools/tools.tsx';

import type { PanelServices, ServiceResult } from '../client/client.types.ts';
import type { ActionFeedback } from '../components/outcome/outcome.types.ts';
import type { ResourceState } from '../components/resource-view/resource-view.types.ts';
import type { PanelProps, PanelResourceKey, PanelTabId } from './panel.types.ts';
import type { ConversationSort } from './tabs/maintenance/maintenance.types.ts';
import type {
  AccountSnapshot,
  ConversationsPreview,
  ConversationsSnapshot,
  DiagnosticsSnapshot,
  McpServerItem,
  ModelItem,
  PluginItem,
  RemoteControlStatus,
  UpdateSnapshot,
} from 'agy/commands/commands.types.ts';
import type { JSX } from '@solidjs/web';
import type { Accessor, Setter } from 'solid-js';

const LOADING = { status: 'loading' } as const;

function tabOf(id: string): PanelTabId {
  switch (id) {
    case 'diagnostics':
    case 'maintenance':
    case 'services':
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
  const sections = createSectionPreferences(() => props.storage);

  return (
    <Sections value={sections}>
      <LinkHost value={props.host.openUrl}>
        <PanelContent host={props.host} />
      </LinkHost>
    </Sections>
  );
}

function PanelContent(props: PanelProps): JSX.Element {
  const sections = useContext(Sections);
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
    services: 0,
    update: 0,
  };

  let isDisposed = false;

  const [activeTab, setActiveTab] = createSignal<PanelTabId>('account');
  const [inFlight, setInFlight] = createSignal(0);
  const [conversationSort, setConversationSort] = createSignal<ConversationSort>('size');

  const [account, setAccount] = createSignal<ResourceState<AccountSnapshot>>(LOADING);
  const [conversations, setConversations] = createSignal<ResourceState<ConversationsSnapshot>>(LOADING);
  const [backups, setBackups] = createSignal<ResourceState<ConversationsPreview>>(LOADING);
  const [remoteControl, setRemoteControl] = createSignal<ResourceState<RemoteControlStatus>>(LOADING);
  const [services, setServices] = createSignal<ResourceState<PanelServices>>(LOADING);
  const [update, setUpdate] = createSignal<ResourceState<UpdateSnapshot>>(LOADING);
  const [mcpServers, setMcpServers] = createSignal<ResourceState<readonly McpServerItem[]>>(LOADING);
  const [plugins, setPlugins] = createSignal<ResourceState<readonly PluginItem[]>>(LOADING);
  const [models, setModels] = createSignal<ResourceState<readonly ModelItem[]>>(LOADING);
  const [diagnostics, setDiagnostics] = createSignal<ResourceState<DiagnosticsSnapshot>>(LOADING);

  const available = createMemo(() => {
    const check = update();

    return check.status === 'ready' && check.value?.available && check.value.installed && check.value.published
      ? t('updates.available', { installed: check.value.installed, published: check.value.published })
      : null;
  });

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

  function checkUpdate(): Promise<void> {
    return load('update', [update, setUpdate], api.getUpdate);
  }

  function loadServices(isFresh: boolean): Promise<void> {
    return load('services', [services, setServices], () => api.getServices(isFresh));
  }

  async function loadDiagnostics(isFresh: boolean): Promise<void> {
    await Promise.all([
      load('diagnostics', [diagnostics, setDiagnostics], () => api.getDiagnostics(isFresh)),
      loadServices(isFresh),
      checkUpdate(),
    ]);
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

  async function loadServicesTab(isFresh: boolean): Promise<void> {
    await Promise.all([loadServices(isFresh), loadRemoteControl(isFresh)]);
  }

  const tabLoaders: Readonly<Record<PanelTabId, (isFresh: boolean) => Promise<void>>> = {
    account: loadAccount,
    diagnostics: loadDiagnostics,
    maintenance: loadMaintenance,
    services: loadServicesTab,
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

  onSettled(() => {
    void refreshTab('account');
    void checkUpdate();
  });

  const updateTimer = setInterval(() => void checkUpdate(), 5 * 60_000);

  onCleanup(() => clearInterval(updateTimer));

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
              { id: 'services', label: t('tabs.services') },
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

        <Show when={activeTab() !== 'diagnostics' && available()}>
          {(release) => (
            <div class="update-notice row" role="status">
              <span>{release()}</span>

              <Button label={t('updates.review')} onClick={() => handleTabChange('diagnostics')} size="sm" variant="outline" />
            </div>
          )}
        </Show>

        <Switch>
          <Match when={activeTab() === 'account'}>
            <AccountTab
              account={account()}
              api={api}
              onCopy={handleCopy}
              onOpenUrl={handleOpenUrl}
              onRefresh={() => track(loadAccount(true))}
              onRefreshRemoteControl={() => track(loadRemoteControl(true))}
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

          <Match when={activeTab() === 'services'}>
            <ServicesTab
              api={api}
              onOpenUrl={handleOpenUrl}
              onRefresh={() => track(loadServices(true))}
              onRefreshRemoteControl={() => track(loadRemoteControl(true))}
              remoteControl={remoteControl()}
              services={services()}
            />
          </Match>

          <Match when={activeTab() === 'diagnostics'}>
            <DiagnosticsTab
              api={api}
              diagnostics={diagnostics()}
              onRefresh={() => refreshTab('diagnostics', true)}
              services={services()}
              update={update()}
            />
          </Match>
        </Switch>

        <Show when={sections?.failed()}>
          <span class="muted" role="status">{t('common.preferences-failed')}</span>
        </Show>
      </div>
    </Locale>
  );
}
