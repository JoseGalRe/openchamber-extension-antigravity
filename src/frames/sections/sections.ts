import { createContext, createEffect, createSignal, onCleanup, untrack } from 'solid-js';

import type { SectionPreferences, SectionStorage } from './sections.types.ts';
import type { Accessor, Context } from 'solid-js';

export const Sections: Context<null | SectionPreferences> = createContext<null | SectionPreferences>(null);

const DEVICE = { scope: 'device' } as const;

/**
 * One boolean per section avoids overwriting changes to unrelated tabs in other frames.
 *
 * @param storage Device storage once advertised by the host.
 *
 * @returns A panel-scoped cache that survives tab unmounts.
 */
export function createSectionPreferences(storage: Accessor<SectionStorage | undefined>): SectionPreferences {
  const [choices, setChoices] = createSignal(new Map<string, boolean>());
  const [failed, setFailed] = createSignal(false);
  const requested = new Set<string>();
  const writing = new Set<string>();

  let isDisposed = false;
  let device: SectionStorage | undefined;

  onCleanup(() => {
    isDisposed = true;
  });

  function report(): void {
    if (!isDisposed) {
      setFailed(true);
    }
  }

  async function save(target: SectionStorage, id: string, collapsed: boolean): Promise<void> {
    if (writing.has(id)) {
      return;
    }

    writing.add(id);

    try {
      await target.set(`sections.v1.${id}`, collapsed, DEVICE);
    } catch {
      report();
    } finally {
      writing.delete(id);
    }

    const latest = choices().get(id);

    if (!isDisposed && latest !== undefined && latest !== collapsed) {
      await save(target, id, latest);
    }
  }

  async function restore(target: SectionStorage, id: string): Promise<void> {
    const value = await target.get(`sections.v1.${id}`, DEVICE);

    if (!isDisposed && typeof value === 'boolean' && !choices().has(id)) {
      setChoices((previous) => new Map(previous).set(id, value));
    }
  }

  createEffect(storage, (available) => {
    device = available;

    if (!device) {
      return;
    }

    // Sync once when storage becomes available. Later toggles save their own section in set().
    const current = untrack(choices);

    for (const id of requested) {
      const choice = current.get(id);

      if (choice === undefined) {
        void restore(device, id).catch(report);
      } else {
        void save(device, id, choice);
      }
    }
  });

  return {
    failed,
    get: (id) => choices().get(id),
    load(id) {
      if (device && !requested.has(id)) {
        void restore(device, id).catch(report);
      }

      requested.add(id);
    },
    set(id, collapsed) {
      setChoices((previous) => new Map(previous).set(id, collapsed));

      if (device) {
        void save(device, id, collapsed);
      }
    },
  };
}
