import { createMemo, createSignal, For, onCleanup, Show, useContext } from 'solid-js';

import { Badge } from 'frames/components/badge/badge.tsx';
import { Button } from 'frames/components/button/button.tsx';
import { Card } from 'frames/components/card/card.tsx';
import { ConfirmRow } from 'frames/components/confirm-row/confirm-row.tsx';
import { Outcome } from 'frames/components/outcome/outcome.tsx';
import { ResourceView } from 'frames/components/resource-view/resource-view.tsx';
import { SearchField } from 'frames/components/search-field/search-field.tsx';
import { Section } from 'frames/components/section/section.tsx';
import { Select } from 'frames/components/select/select.tsx';
import { TextField } from 'frames/components/text-field/text-field.tsx';
import { TextLinks } from 'frames/components/text-links/text-links.tsx';
import { Toggle } from 'frames/components/toggle/toggle.tsx';
import { MISSING_FIELDS, MISSING_TARGET } from 'frames/locale/locale.messages.ts';
import { Locale } from 'frames/locale/locale.ts';

import type { ToolsActionResult, ToolsTabProps } from './tools.types.ts';
import type { ModelItem } from 'agy/commands/commands.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { JSX } from '@solidjs/web';

function modelsMatching(models: readonly ModelItem[], query: string): readonly ModelItem[] {
  return query
    ? models.filter((model) => model.id.toLowerCase().includes(query) || model.name.toLowerCase().includes(query))
    : models;
}

/**
 * Tools tab: manages `agy` MCP servers, `agy` plugins, and lists available models.
 *
 * @param props MCP servers, plugins, models, and callbacks.
 *
 * @returns Rendered Tools workspace.
 */
export function ToolsTab(props: ToolsTabProps): JSX.Element {
  const { t } = useContext(Locale);

  const [isBusy, setBusy] = createSignal(false);
  const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);
  const [isAddingMcp, setAddingMcp] = createSignal(false);
  const [mcpName, setMcpName] = createSignal('');
  const [mcpType, setMcpType] = createSignal<'http' | 'stdio'>('stdio');
  const [mcpTarget, setMcpTarget] = createSignal('');
  const [mcpArgs, setMcpArgs] = createSignal('');
  const [removingMcp, setRemovingMcp] = createSignal<null | string>(null);

  const [pluginTarget, setPluginTarget] = createSignal('');
  const [isCheckingPlugin, setCheckingPlugin] = createSignal(false);
  const [pluginPath, setPluginPath] = createSignal('');
  const [validation, setValidation] = createSignal<ActionFeedback | null>(null);
  const [uninstallingPlugin, setUninstallingPlugin] = createSignal<null | string>(null);
  const [modelQuery, setModelQuery] = createSignal('');

  const filteredModels = createMemo(() => modelsMatching(props.models.value ?? [], modelQuery().trim().toLowerCase()));

  let isDisposed = false;

  onCleanup(() => {
    isDisposed = true;
  });

  async function validatePlugin(): Promise<void> {
    setBusy(true);
    setValidation(null);

    const result = await props.api.validatePlugin(pluginPath().trim());

    if (isDisposed) {
      return;
    }

    setBusy(false);
    setValidation(result.ok ? { ok: result.value.ok, text: result.value.message } : { ok: false, text: result.message });
  }

  /**
   * Runs one mutating call, shows its outcome, and reloads the tab after it.
   *
   * @param action The service call.
   * @param args Its arguments.
   *
   * @returns `true` only when the service ran the action and `agy` reported success.
   */
  async function didActionSucceed<A extends readonly unknown[]>(
    action: (...args: A) => Promise<ToolsActionResult>,
    ...args: A
  ): Promise<boolean> {
    setBusy(true);
    setFeedback(null);

    const result = await action(...args);

    if (isDisposed) {
      return false;
    }

    setBusy(false);

    if (!result.ok) {
      setFeedback({ ok: false, text: result.message });

      return false;
    }

    setFeedback({ ok: result.value.ok, text: result.value.message });
    await props.onRefresh();

    return result.value.ok;
  }

  async function handleAddMcp(): Promise<void> {
    const name = mcpName().trim();
    const target = mcpTarget().trim();

    if (!name || !target) {
      setFeedback(MISSING_FIELDS);

      return;
    }

    const args = mcpType() === 'stdio' ? mcpArgs().match(/\S+/gu) ?? [] : [];
    const type = mcpType();

    const isAdded = await didActionSucceed(props.api.addMcpServer, { ...(args.length > 0 && { args }), name, target, type });

    // A failed add keeps the form as typed, so the user can correct it.
    if (!isAdded || isDisposed) {
      return;
    }

    setAddingMcp(false);
    setMcpName('');
    setMcpTarget('');
    setMcpArgs('');
  }

  async function handleRemoveMcp(name: string): Promise<void> {
    await didActionSucceed(props.api.removeMcpServer, name);

    if (!isDisposed) {
      setRemovingMcp(null);
    }
  }

  async function handleInstallPlugin(): Promise<void> {
    const target = pluginTarget().trim();

    if (!target) {
      setFeedback(MISSING_TARGET);

      return;
    }

    const isInstalled = await didActionSucceed(props.api.installPlugin, target);

    if (isInstalled && !isDisposed) {
      setPluginTarget('');
    }
  }

  async function handleUninstallPlugin(name: string): Promise<void> {
    await didActionSucceed(props.api.uninstallPlugin, name);

    if (!isDisposed) {
      setUninstallingPlugin(null);
    }
  }

  return (
    <div class="tab-grid">
      <Outcome feedback={feedback()} />

      <Section
        action={(
          <Button
            disabled={isBusy()}
            label={isAddingMcp() ? t('tools.servers.close') : t('tools.servers.add')}
            onClick={() => setAddingMcp(!isAddingMcp())}
            size="sm"
            variant="outline"
          />
        )}
        id="tools.servers"
        summary={props.mcpServers.value?.length.toString()}
        title={t('tools.servers.title')}>
        <Show when={isAddingMcp()}>
          <Card>
            <div class="form-grid">
              <TextField
                disabled={isBusy()}
                label={t('tools.servers.name')}
                onChange={setMcpName}
                placeholder={t('tools.servers.name-example')}
                value={mcpName()}
              />

              <Select
                disabled={isBusy()}
                label={t('tools.servers.transport')}
                onChange={(value) => setMcpType(value === 'http' ? 'http' : 'stdio')}
                options={[
                  { id: 'stdio', label: t('tools.servers.stdio') },
                  { id: 'http', label: t('tools.servers.http') },
                ]}
                value={mcpType()}
              />

              <TextField
                disabled={isBusy()}
                label={mcpType() === 'http' ? t('tools.servers.url') : t('tools.servers.command')}
                onChange={setMcpTarget}
                placeholder={mcpType() === 'http' ? 'https://example.com/mcp' : t('tools.servers.command-example')}
                value={mcpTarget()}
              />

              <Show when={mcpType() === 'stdio'}>
                <TextField
                  disabled={isBusy()}
                  label={t('tools.servers.arguments')}
                  onChange={setMcpArgs}
                  placeholder={t('tools.servers.space-separated')}
                  value={mcpArgs()}
                />
              </Show>

              <div class="row-start">
                <Button
                  disabled={isBusy()}
                  label={t('tools.servers.save')}
                  onClick={() => void handleAddMcp()}
                  size="sm"
                  variant="default"
                />
              </div>
            </div>
          </Card>
        </Show>

        <ResourceView errorTitle={t('tools.servers.unavailable')} lines={3} resource={props.mcpServers}>
          {(servers) => (
            <Show
              fallback={<p class="empty-state">{t('tools.servers.empty')}</p>}
              when={servers().length > 0}>
              <div class="item-list">
                <For each={servers()} keyed={(server) => server.name}>
                  {(server) => (
                    <div class="item-row">
                      <div class="item-head">
                        <strong class="truncate">{server().name}</strong>

                        <div class="item-head-control label-hidden">
                          <Toggle
                            checked={server().enabled}
                            disabled={isBusy()}
                            label={server().name}
                            onChange={(checked) => void didActionSucceed(props.api.toggleMcpServer, server().name, checked)}
                          />
                        </div>
                      </div>

                      <Show when={server().detail}>
                        {(detail) => <span class="muted mono item-detail"><TextLinks text={detail()} /></span>}
                      </Show>

                      <div class="item-footer">
                        <Button
                          ariaLabel={`${t('tools.servers.remove')} ${server().name}`}
                          disabled={isBusy()}
                          label={t('tools.servers.remove')}
                          onClick={() => setRemovingMcp(server().name)}
                          size="sm"
                          variant="destructive"
                        />
                      </div>

                      <Show when={removingMcp() === server().name}>
                        <ConfirmRow
                          busy={isBusy()}
                          confirmLabel={t('tools.servers.remove')}
                          message={t('tools.servers.confirm-remove', { name: server().name })}
                          onCancel={() => setRemovingMcp(null)}
                          onConfirm={() => void handleRemoveMcp(server().name)}
                        />
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          )}
        </ResourceView>
      </Section>

      <Section
        action={(
          <Button
            disabled={isBusy()}
            label={isCheckingPlugin() ? t('tools.plugins.close-check') : t('tools.plugins.check')}
            onClick={() => setCheckingPlugin(!isCheckingPlugin())}
            size="sm"
            variant="outline"
          />
        )}
        defaultCollapsed={true}
        id="tools.plugins"
        summary={props.plugins.value?.length.toString()}
        title={t('tools.plugins.title')}>
        <Show when={isCheckingPlugin()}>
          <Card class="plugin-check">
            <TextField
              disabled={isBusy()}
              label={t('tools.plugins.local-path')}
              onChange={(path) => {
                setPluginPath(path);
                setValidation(null);
              }}
              placeholder={t('tools.plugins.path-example')}
              value={pluginPath()}
            />

            <span class="muted">
              {t('tools.plugins.instructions')}
            </span>

            <div class="row-start">
              <Button
                disabled={isBusy() || !pluginPath().trim()}
                label={t('tools.plugins.validate')}
                onClick={() => void validatePlugin()}
                size="sm"
                variant="default"
              />
            </div>

            <Outcome feedback={validation()} />
          </Card>
        </Show>

        <Card>
          <div class="install-row label-hidden">
            <TextField
              disabled={isBusy()}
              label={t('tools.plugins.target')}
              onChange={setPluginTarget}
              placeholder={t('tools.plugins.placeholder')}
              value={pluginTarget()}
            />

            <Button
              disabled={isBusy()}
              label={t('tools.plugins.install')}
              onClick={() => void handleInstallPlugin()}
              size="sm"
              variant="default"
            />
          </div>

          <div class="row-start">
            <Button
              disabled={isBusy()}
              label={t('tools.plugins.import-claude')}
              onClick={() => void didActionSucceed(props.api.importPlugins, 'claude')}
              size="sm"
              variant="outline"
            />

            <Button
              disabled={isBusy()}
              label={t('tools.plugins.import-gemini')}
              onClick={() => void didActionSucceed(props.api.importPlugins, 'gemini')}
              size="sm"
              variant="outline"
            />
          </div>
        </Card>

        <ResourceView errorTitle={t('tools.plugins.unavailable')} lines={2} resource={props.plugins}>
          {(plugins) => (
            <Show
              fallback={(
                <p class="empty-state">
                  {t('tools.plugins.empty')}
                </p>
              )}
              when={plugins().length > 0}>
              <div class="item-list">
                <For each={plugins()} keyed={(plugin) => plugin.name}>
                  {(plugin) => (
                    <div class="item-row">
                      <div class="item-head">
                        <div class="row-start truncate">
                          <strong class="truncate">{plugin().name}</strong>

                          <Show when={plugin().version}>
                            {(version) => <Badge label={version()} tone="neutral" />}
                          </Show>
                        </div>

                        <div class="item-head-control label-hidden">
                          <Toggle
                            checked={plugin().enabled}
                            disabled={isBusy()}
                            label={plugin().name}
                            onChange={(checked) => void didActionSucceed(props.api.togglePlugin, plugin().name, checked)}
                          />
                        </div>
                      </div>

                      <Show when={plugin().description}>
                        {(desc) => <span class="muted item-detail"><TextLinks text={desc()} /></span>}
                      </Show>

                      <div class="item-footer">
                        <Button
                          ariaLabel={`${t('tools.plugins.uninstall')} ${plugin().name}`}
                          disabled={isBusy()}
                          label={t('tools.plugins.uninstall')}
                          onClick={() => setUninstallingPlugin(plugin().name)}
                          size="sm"
                          variant="destructive"
                        />
                      </div>

                      <Show when={uninstallingPlugin() === plugin().name}>
                        <ConfirmRow
                          busy={isBusy()}
                          confirmLabel={t('tools.plugins.uninstall')}
                          message={t('tools.plugins.confirm-uninstall', { name: plugin().name })}
                          onCancel={() => setUninstallingPlugin(null)}
                          onConfirm={() => void handleUninstallPlugin(plugin().name)}
                        />
                      </Show>
                    </div>
                  )}
                </For>
              </div>
            </Show>
          )}
        </ResourceView>
      </Section>

      <Section
        defaultCollapsed={true}
        id="tools.models"
        summary={props.models.value?.length.toString()}
        title={t('tools.models.title')}
        wide={true}>
        <ResourceView errorTitle={t('tools.models.unavailable')} lines={3} resource={props.models}>
          {(models) => (
            <Card>
              <SearchField label={t('tools.models.filter')} onChange={setModelQuery} placeholder={t('tools.models.placeholder')} value={modelQuery()} />

              <Show
                fallback={(
                  <p class="empty-state">
                    {models().length === 0 ? t('tools.models.sign-in') : t('tools.models.empty')}
                  </p>
                )}
                when={filteredModels().length > 0}>
                <div class="item-list">
                  <For each={filteredModels()} keyed={(model) => model.id}>
                    {(model) => (
                      <div class="row">
                        <span class="truncate">{model().name}</span>

                        <span class="muted mono">{model().id}</span>
                      </div>
                    )}
                  </For>
                </div>
              </Show>
            </Card>
          )}
        </ResourceView>
      </Section>
    </div>
  );
}
