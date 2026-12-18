import type { FrameServiceHost } from '../client/client.types.ts';
import type { LocaleHost } from '../locale/locale.types.ts';
import type { SectionStorage } from '../sections/sections.types.ts';
import type { HostClient } from '@openchamber/sdk';

/**
 * Available tabs inside the Antigravity Panel.
 */
export type PanelTabId = 'account' | 'diagnostics' | 'maintenance' | 'services' | 'tools';

/**
 * The part of OpenChamber's frame host the Panel uses: the local service, opening links, and the clipboard.
 */
export type PanelHost = FrameServiceHost & LocaleHost & Pick<HostClient, 'openUrl' | 'writeClipboard'>;

/**
 * Resources the Panel reads from the local service, each with its own load state and request sequence.
 */
export type PanelResourceKey =
  | 'account'
  | 'backups'
  | 'conversations'
  | 'diagnostics'
  | 'mcpServers'
  | 'models'
  | 'plugins'
  | 'remoteControl'
  | 'services'
  | 'update';

/**
 * Props for the top-level Panel component.
 */
export type PanelProps = {
  /**
   * OpenChamber frame host.
   */
  readonly host: PanelHost;
  /**
   * Present only when the current host supports device preferences.
   */
  readonly storage?: SectionStorage | undefined;
};
