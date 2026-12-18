import type {
  CommandActionResult,
  McpServerItem,
  ModelItem,
  PluginItem,
} from 'agy/commands/commands.types.ts';
import type { AntigravityApi, ServiceResult } from 'frames/client/client.types.ts';
import type { ResourceState } from 'frames/components/resource-view/resource-view.types.ts';

/**
 * Result of a mutating service call, as the Tools tab runs it.
 */
export type ToolsActionResult = ServiceResult<CommandActionResult>;

/**
 * Props for the Tools tab.
 */
export type ToolsTabProps = {
  /**
   * Typed service API client.
   */
  readonly api: AntigravityApi;
  /**
   * MCP servers resource.
   */
  readonly mcpServers: ResourceState<readonly McpServerItem[]>;
  /**
   * Available models resource.
   */
  readonly models: ResourceState<readonly ModelItem[]>;
  /**
   * Reloads MCP servers, plugins, and models.
   *
   * @example
   * ```ts
   * await onRefresh();
   * ```
   */
  readonly onRefresh: () => Promise<void>;
  /**
   * Plugins resource.
   */
  readonly plugins: ResourceState<readonly PluginItem[]>;
};
