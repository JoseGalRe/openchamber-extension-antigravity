import { RemoteControlSection } from './sections/remote-control/remote-control.tsx';
import { SharedServerSection } from './sections/shared-server/shared-server.tsx';

import type { ServicesTabProps } from './services.types.ts';
import type { JSX } from '@solidjs/web';

/**
 * Shared server and Remote Control on the CLI host.
 *
 * @param props Service snapshots and host actions.
 *
 * @returns The services tab.
 */
export function ServicesTab(props: ServicesTabProps): JSX.Element {
  return (
    <div class="tab-grid">
      <SharedServerSection api={props.api} onRefresh={props.onRefresh} services={props.services} />

      <RemoteControlSection
        api={props.api}
        onOpenUrl={props.onOpenUrl}
        onRefresh={props.onRefreshRemoteControl}
        remoteControl={props.remoteControl}
      />
    </div>
  );
}
