import { createMemo, createSignal, For, onCleanup, Show } from 'solid-js';

import {
  Badge,
  Button,
  Card,
  ConfirmRow,
  Outcome,
  ResourceView,
  SearchField,
  Section,
  Select,
  TextField,
  Toggle,
} from '../../ui/ui.tsx';

import type { ModelItem } from '../../../agy/commands/commands.types.ts';
import type { ActionFeedback } from '../../ui/ui.types.ts';
import type { ToolsActionResult, ToolsTabProps } from '../panel.types.ts';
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
      setFeedback({ ok: false, text: 'Enter both a server name and a command or URL.' });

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
      setFeedback({ ok: false, text: 'Enter a plugin name or marketplace target.' });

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
            label={isAddingMcp() ? 'Close' : 'Add server'}
            onClick={() => setAddingMcp(!isAddingMcp())}
            size="sm"
            variant="outline"
          />
        )}
        title="MCP Servers">
        <Show when={isAddingMcp()}>
          <Card>
            <div class="form-grid">
              <TextField
                disabled={isBusy()}
                label="Server name"
                onChange={setMcpName}
                placeholder="e.g. fs"
                value={mcpName()}
              />

              <Select
                disabled={isBusy()}
                label="Transport"
                onChange={(value) => setMcpType(value === 'http' ? 'http' : 'stdio')}
                options={[
                  { id: 'stdio', label: 'stdio command' },
                  { id: 'http', label: 'http endpoint' },
                ]}
                value={mcpType()}
              />

              <TextField
                disabled={isBusy()}
                label={mcpType() === 'http' ? 'Server URL' : 'Command'}
                onChange={setMcpTarget}
                placeholder={mcpType() === 'http' ? 'https://example.com/mcp' : 'e.g. npx'}
                value={mcpTarget()}
              />

              <Show when={mcpType() === 'stdio'}>
                <TextField
                  disabled={isBusy()}
                  label="Arguments (optional)"
                  onChange={setMcpArgs}
                  placeholder="Space-separated"
                  value={mcpArgs()}
                />
              </Show>

              <div class="row-start">
                <Button
                  disabled={isBusy()}
                  label="Save server"
                  onClick={() => void handleAddMcp()}
                  size="sm"
                  variant="default"
                />
              </div>
            </div>
          </Card>
        </Show>

        <ResourceView errorTitle="MCP servers unavailable" lines={3} resource={props.mcpServers}>
          {(servers) => (
            <Show
              fallback={<p class="empty-state">No MCP servers configured in agy. Use “Add server” to register one.</p>}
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
                        <span class="muted mono item-detail">{server().detail}</span>
                      </Show>

                      <div class="item-footer">
                        <Button
                          ariaLabel={`Remove ${server().name}`}
                          disabled={isBusy()}
                          label="Remove"
                          onClick={() => setRemovingMcp(server().name)}
                          size="sm"
                          variant="destructive"
                        />
                      </div>

                      <Show when={removingMcp() === server().name}>
                        <ConfirmRow
                          busy={isBusy()}
                          confirmLabel="Remove"
                          message={`Remove MCP server "${server().name}" from agy?`}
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
            label={isCheckingPlugin() ? 'Close check' : 'Check plugin'}
            onClick={() => setCheckingPlugin(!isCheckingPlugin())}
            size="sm"
            variant="outline"
          />
        )}
        title="Plugins">
        <Show when={isCheckingPlugin()}>
          <Card class="plugin-check">
            <TextField
              disabled={isBusy()}
              label="Local plugin path"
              onChange={(path) => {
                setPluginPath(path);
                setValidation(null);
              }}
              placeholder="/path/to/plugin.zip"
              value={pluginPath()}
            />

            <span class="muted">
              Enter an absolute folder, plugin.json or ZIP path on the CLI host. Warnings fail the check. Nothing is installed.
            </span>

            <div class="row-start">
              <Button
                disabled={isBusy() || !pluginPath().trim()}
                label="Validate"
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
              label="Plugin to install"
              onChange={setPluginTarget}
              placeholder="Install plugin (name or plugin@marketplace)"
              value={pluginTarget()}
            />

            <Button
              disabled={isBusy()}
              label="Install"
              onClick={() => void handleInstallPlugin()}
              size="sm"
              variant="default"
            />
          </div>

          <div class="row-start">
            <Button
              disabled={isBusy()}
              label="Import from Claude"
              onClick={() => void didActionSucceed(props.api.importPlugins, 'claude')}
              size="sm"
              variant="outline"
            />

            <Button
              disabled={isBusy()}
              label="Import from Gemini"
              onClick={() => void didActionSucceed(props.api.importPlugins, 'gemini')}
              size="sm"
              variant="outline"
            />
          </div>
        </Card>

        <ResourceView errorTitle="Plugins unavailable" lines={2} resource={props.plugins}>
          {(plugins) => (
            <Show
              fallback={(
                <p class="empty-state">
                  No agy plugins installed. Install by name above or import from Claude/Gemini.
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
                        {(desc) => <span class="muted item-detail">{desc()}</span>}
                      </Show>

                      <div class="item-footer">
                        <Button
                          ariaLabel={`Uninstall ${plugin().name}`}
                          disabled={isBusy()}
                          label="Uninstall"
                          onClick={() => setUninstallingPlugin(plugin().name)}
                          size="sm"
                          variant="destructive"
                        />
                      </div>

                      <Show when={uninstallingPlugin() === plugin().name}>
                        <ConfirmRow
                          busy={isBusy()}
                          confirmLabel="Uninstall"
                          message={`Uninstall agy plugin "${plugin().name}"?`}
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

      <Section title="Available Models" wide={true}>
        <ResourceView errorTitle="Models unavailable" lines={3} resource={props.models}>
          {(models) => (
            <Card>
              <SearchField label="Filter models" onChange={setModelQuery} placeholder="Filter models…" value={modelQuery()} />

              <Show
                fallback={(
                  <p class="empty-state">
                    {models().length === 0 ? 'Sign in to agy to inspect available models.' : 'No models match your filter.'}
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
