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

import { ToolsTab } from './tools.tsx';

import type { CommandActionResult } from 'agy/commands/commands.types.ts';
import type { ServiceResult } from 'frames/client/client.types.ts';

afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe('ToolsTab', () => {
  it('checks a local plugin separately from installation and drops findings when the path changes', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const { dispose, root } = mountView(() => (
      <ToolsTab api={api} mcpServers={ready([])} models={ready([])} onRefresh={onRefresh} plugins={ready([])} />
    ));

    getByRole(root, 'button', 'Plugins').click();

    await flush();

    getByRole(root, 'button', 'Check plugin').click();

    await flush();

    expect(getByRole(root, 'button', 'Validate').hasAttribute('disabled')).toBe(true);
    await typeInto(getByLabelText(root, 'Local plugin path'), 'demo');

    getByRole(root, 'button', 'Validate').click();

    await flush();

    expect(getByRole(root, 'alert', 'Error: Enter an absolute local plugin path.')).toBeTruthy();

    await typeInto(getByLabelText(root, 'Local plugin path'), ' /work/my plugin.zip ');
    expect(queryAllByRole(root, 'alert')).toHaveLength(0);

    vi.mocked(api.validatePlugin).mockResolvedValueOnce({ ok: true, value: { message: 'Missing version', ok: false } });
    getByRole(root, 'button', 'Validate').click();

    await flush();

    expect(api.validatePlugin).toHaveBeenLastCalledWith('/work/my plugin.zip');
    expect(getByRole(root, 'alert', 'Error: Missing version')).toBeTruthy();

    vi.mocked(api.validatePlugin).mockReturnValueOnce(done('Strict validation passed.'));
    getByRole(root, 'button', 'Validate').click();

    await flush();

    expect(getByRole(root, 'status', 'Done: Strict validation passed.')).toBeTruthy();
    expect(api.installPlugin).not.toHaveBeenCalled();
    expect(onRefresh).not.toHaveBeenCalled();

    const pending = deferred<ServiceResult<CommandActionResult>>();

    vi.mocked(api.validatePlugin).mockReturnValueOnce(pending.promise);
    getByRole(root, 'button', 'Validate').click();

    await flush();

    expect(getByLabelText(root, 'Local plugin path').disabled).toBe(true);

    dispose();

    pending.resolve({ ok: true, value: { message: 'Late', ok: true } });

    await flush();

    expect(root.textContent).toBe('');
  });

  it.each(['Remove fs', 'Uninstall demo'])('does not refresh a closed tab after %s completes', async (label) => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());
    const pending = deferred<ServiceResult<CommandActionResult>>();

    vi.mocked(api.removeMcpServer).mockReturnValueOnce(pending.promise);
    vi.mocked(api.uninstallPlugin).mockReturnValueOnce(pending.promise);

    const { dispose, root } = mountView(() => (
      <ToolsTab
        api={api}
        mcpServers={ready([{ detail: '', enabled: true, name: 'fs' }])}
        models={ready([])}
        onRefresh={onRefresh}
        plugins={ready([{ enabled: true, name: 'demo' }])}
      />
    ));

    getByRole(root, 'button', 'Plugins').click();

    await flush();

    getByRole(root, 'button', label).click();

    await flush();

    getByRole(getByRole(root, 'alert'), 'button', label.split(' ', 1)[0]).click();

    dispose();

    pending.resolve({ ok: true, value: { message: 'Late', ok: true } });

    await flush();

    expect(onRefresh).not.toHaveBeenCalled();
  });

  it('keeps the MCP form and the plugin target when the action fails', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const view = mountView(() => (
      <ToolsTab
        api={api}
        mcpServers={ready([{ detail: '', enabled: false, name: 'api' }])}
        models={ready([{ id: 'g1', name: 'Gemini' }])}
        onRefresh={onRefresh}
        plugins={ready([{ enabled: false, name: 'plug' }])}
      />
    ));

    getByRole(view.root, 'button', 'Add server').click();

    await flush();

    getByRole(view.root, 'button', 'Save server').click();

    await flush();

    expect(getByRole(view.root, 'alert', 'Error: Enter both a server name and a command or URL.')).toBeTruthy();

    await typeInto(getByLabelText(view.root, 'Server name'), 'remote');
    await chooseOption(view.root, 'Transport', 'http endpoint');
    expect(queryAllByRole(view.root, 'textbox', 'Arguments (optional)')).toHaveLength(0);
    await typeInto(getByLabelText(view.root, 'Server URL'), 'https://example.com/mcp');
    getByRole(view.root, 'button', 'Save server').click();

    await flush();

    expect(api.addMcpServer).toHaveBeenCalledWith({ name: 'remote', target: 'https://example.com/mcp', type: 'http' });
    expect(getByRole(view.root, 'alert', 'Error: add failed')).toBeTruthy();
    expect(getByLabelText(view.root, 'Server name').value).toBe('remote');
    expect(getByLabelText(view.root, 'Server URL').value).toBe('https://example.com/mcp');

    // The service ran it, but agy refused: still kept.
    vi.mocked(api.addMcpServer).mockResolvedValueOnce({ ok: true, value: { message: 'agy refused', ok: false } });
    getByRole(view.root, 'button', 'Save server').click();

    await flush();

    expect(getByRole(view.root, 'alert', 'Error: agy refused')).toBeTruthy();
    expect(getByLabelText(view.root, 'Server name').value).toBe('remote');

    await chooseOption(view.root, 'Transport', 'stdio command');
    await typeInto(getByLabelText(view.root, 'Command'), 'local-server');
    await typeInto(getByLabelText(view.root, 'Arguments (optional)'), ' '.repeat(3));

    getByRole(view.root, 'button', 'Save server').click();

    await flush();

    expect(api.addMcpServer).toHaveBeenLastCalledWith({ name: 'remote', target: 'local-server', type: 'stdio' });

    getByRole(view.root, 'button', 'Close').click();

    await flush();

    getByRole(view.root, 'button', 'Plugins').click();
    getByRole(view.root, 'button', 'Available Models').click();

    await flush();

    getByRole(view.root, 'button', 'Install').click();

    await flush();

    expect(getByRole(view.root, 'alert', 'Error: Enter a plugin name or marketplace target.')).toBeTruthy();

    await typeInto(getByLabelText(view.root, 'Plugin to install'), 'new-plugin');
    getByRole(view.root, 'button', 'Install').click();

    await flush();

    expect(getByRole(view.root, 'alert', 'Error: install failed')).toBeTruthy();
    expect(getByLabelText(view.root, 'Plugin to install').value).toBe('new-plugin');

    getByRole(view.root, 'switch', 'api').click();

    await flush();

    getByRole(view.root, 'switch', 'plug').click();

    await flush();

    expect(api.toggleMcpServer).toHaveBeenCalledWith('api', true);
    expect(api.togglePlugin).toHaveBeenCalledWith('plug', true);

    getByRole(view.root, 'button', 'Remove api').click();

    await flush();

    getByRole(view.root, 'button', 'Cancel').click();

    await flush();

    getByRole(view.root, 'button', 'Uninstall plug').click();

    await flush();

    getByRole(view.root, 'button', 'Cancel').click();

    await flush();

    expect(api.removeMcpServer).not.toHaveBeenCalled();
    expect(api.uninstallPlugin).not.toHaveBeenCalled();

    await typeInto(getByLabelText(view.root, 'Filter models', 'searchbox'), 'nonexistent');
    expect(view.root.textContent).toContain('No models match your filter.');

    view.dispose();
  });

  it('shows each failed list in its own banner and empty lists as empty states', async () => {
    const api = makeFailingApi();
    const onRefresh = vi.fn<() => Promise<void>>(() => Promise.resolve());

    const failed = mountView(() => (
      <ToolsTab
        api={api}
        mcpServers={{ error: 'mcp down', status: 'error' }}
        models={{ status: 'loading' }}
        onRefresh={onRefresh}
        plugins={{ error: 'plugins down', status: 'error', value: [{ enabled: true, name: 'kept' }] }}
      />
    ));

    getByRole(failed.root, 'button', 'Plugins').click();

    await flush();

    expect(failed.root.textContent).toContain('MCP servers unavailable');
    expect(failed.root.textContent).toContain('mcp down');
    expect(failed.root.textContent).toContain('plugins down');
    expect(getByRole(failed.root, 'switch', 'kept')).toBeTruthy();

    failed.dispose();

    const empty = mountView(() => (
      <ToolsTab api={api} mcpServers={ready([])} models={ready([])} onRefresh={onRefresh} plugins={ready([])} />
    ));

    getByRole(empty.root, 'button', 'Plugins').click();
    getByRole(empty.root, 'button', 'Available Models').click();

    await flush();

    expect(empty.root.textContent).toContain('No MCP servers configured');
    expect(empty.root.textContent).toContain('No agy plugins installed');
    expect(empty.root.textContent).toContain('Sign in to agy to inspect available models.');

    empty.dispose();
  });
});
