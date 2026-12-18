import { vi } from 'vite-plus/test';

import type { CommandActionResult } from 'agy/commands/commands.types.ts';
import type { AntigravityApi, ServiceResult } from 'frames/client/client.types.ts';
import type { ActionFeedback } from 'frames/components/outcome/outcome.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

function fail(message: string): Promise<ServiceResult<never>> {
  return Promise.resolve({ failure: 'refused', message, ok: false });
}

/**
 * Creates an independent service client for a tab test.
 *
 * @returns A mock API whose actions fail by default, except for cancelling a login.
 */
export function makeFailingApi(): AntigravityApi {
  return {
    addMcpServer: vi.fn<AntigravityApi['addMcpServer']>(() => fail('add failed')),
    cancelLogin: vi.fn<AntigravityApi['cancelLogin']>(() => Promise.resolve({ ok: true, value: { ok: true } })),
    cleanConversations: vi.fn<AntigravityApi['cleanConversations']>(() => fail('clean failed')),
    compactConversations: vi.fn<AntigravityApi['compactConversations']>(() => fail('compact failed')),
    deleteBackups: vi.fn<AntigravityApi['deleteBackups']>(() => fail('delete backups failed')),
    dispose: vi.fn<AntigravityApi['dispose']>(),
    getAccount: vi.fn<AntigravityApi['getAccount']>(() => fail('account failed')),
    getDiagnostics: vi.fn<AntigravityApi['getDiagnostics']>(() => fail('diag failed')),
    getRemoteControl: vi.fn<AntigravityApi['getRemoteControl']>(() => fail('rc failed')),
    getServices: vi.fn<AntigravityApi['getServices']>(() => fail('services failed')),
    getUpdate: vi.fn<AntigravityApi['getUpdate']>(() => fail('check failed')),
    importPlugins: vi.fn<AntigravityApi['importPlugins']>(() => fail('import failed')),
    installPlugin: vi.fn<AntigravityApi['installPlugin']>(() => fail('install failed')),
    listBackups: vi.fn<AntigravityApi['listBackups']>(() => fail('backups failed')),
    listConversations: vi.fn<AntigravityApi['listConversations']>(() => fail('list failed')),
    listMcpServers: vi.fn<AntigravityApi['listMcpServers']>(() => fail('mcp failed')),
    listModels: vi.fn<AntigravityApi['listModels']>(() => fail('models failed')),
    listPlugins: vi.fn<AntigravityApi['listPlugins']>(() => fail('plugins failed')),
    logout: vi.fn<AntigravityApi['logout']>(() => fail('logout failed')),
    previewClean: vi.fn<AntigravityApi['previewClean']>(() => fail('preview clean failed')),
    previewCompact: vi.fn<AntigravityApi['previewCompact']>(() => fail('preview compact failed')),
    removeMcpServer: vi.fn<AntigravityApi['removeMcpServer']>(() => fail('remove failed')),
    runUpdate: vi.fn<AntigravityApi['runUpdate']>(() => fail('update failed')),
    setRemoteControl: vi.fn<AntigravityApi['setRemoteControl']>(() => fail('rc set failed')),
    setServer: vi.fn<AntigravityApi['setServer']>(() => fail('server failed')),
    startLogin: vi.fn<AntigravityApi['startLogin']>(() => fail('start failed')),
    submitLoginCode: vi.fn<AntigravityApi['submitLoginCode']>(() => fail('submit failed')),
    toggleMcpServer: vi.fn<AntigravityApi['toggleMcpServer']>(() => fail('toggle failed')),
    togglePlugin: vi.fn<AntigravityApi['togglePlugin']>(() => fail('toggle plugin failed')),
    undoCompact: vi.fn<AntigravityApi['undoCompact']>(() => fail('undo failed')),
    uninstallPlugin: vi.fn<AntigravityApi['uninstallPlugin']>(() => fail('uninstall failed')),
    validatePlugin: vi.fn<AntigravityApi['validatePlugin']>(() => fail('Enter an absolute local plugin path.')),
  };
}

/**
 * Builds a loaded tab resource.
 *
 * @param value The service snapshot.
 *
 * @returns The resource in its ready state.
 */
export function ready<T>(value: T): ResourceState<T> {
  return { status: 'ready', value };
}

/**
 * Models a successful service action.
 *
 * @param message The result shown by the tab.
 *
 * @returns The completed action.
 */
export function done(message: string): Promise<ServiceResult<CommandActionResult>> {
  return Promise.resolve({ ok: true, value: { message, ok: true } });
}

/**
 * Simulates a host opening a link successfully.
 *
 * @returns No inline feedback.
 */
export function noFeedback(): Promise<ActionFeedback | null> {
  return Promise.resolve(null);
}
