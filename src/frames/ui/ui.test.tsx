import { render } from '@solidjs/web';
import { createSignal, flush } from 'solid-js';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { getByLabelText, getByRole, queryAllByRole, flush as settle } from '../testing/testing.ts';

import {
  AntigravityMark,
  Badge,
  Banner,
  Button,
  Card,
  ConfirmRow,
  FieldRow,
  IconButton,
  Meter,
  Outcome,
  RefreshIcon,
  ResourceView,
  SearchField,
  Section,
  Select,
  SkeletonLines,
  Tabs,
  TextField,
  Toggle,
} from './ui.tsx';

import type { ActionFeedback, ResourceState } from './ui.types.ts';
import type { JSX } from '@solidjs/web';

function renderValue(value: () => { readonly name: string }): JSX.Element {
  return <p>{value().name}</p>;
}

function mount(): HTMLDivElement {
  const root = document.createElement('div');

  document.body.append(root);

  return root;
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('ui primitives', () => {
  it('mounts SDK kit wrappers and updates props reactively', () => {
    const root = mount();
    const [label, setLabel] = createSignal('Click me');
    const [ariaLabel, setAriaLabel] = createSignal<string | undefined>('Click me now');
    const onClick = vi.fn<() => void>();

    const dispose = render(
      () => (
        <div>
          <Button ariaLabel={ariaLabel()} label={label()} onClick={onClick} />

          <Badge label="Ready" tone="success" />

          <Banner body="Notice" title="Info" tone="info" />

          <Tabs activeId="a" items={[{ id: 'a', label: 'A' }]} onChange={onClick} />

          <TextField
            autocomplete="off"
            label="Code"
            maxLength={512}
            onChange={onClick}
            password={true}
            spellcheck={false}
            value=""
          />

          <TextField label="Plain" onChange={onClick} value="" />

          <TextField inputMode="numeric" label="Count" onChange={onClick} value="0" />

          <SearchField label="Filter" onChange={onClick} value="" />

          <Select label="Sort" onChange={onClick} options={[{ id: 'size', label: 'Size' }]} value="size" />

          <Toggle checked={false} label="Enable" onChange={onClick} />
        </div>
      ),
      root,
    );

    getByRole(root, 'button', 'Click me now').click();
    expect(onClick).toHaveBeenCalledTimes(1);

    setLabel('Updated');
    setAriaLabel(undefined);
    flush();
    expect(getByRole(root, 'button', 'Updated').getAttribute('aria-label')).toBe('Updated');

    const code = getByLabelText(root, 'Code');

    expect(code.type).toBe('password');
    expect(code.getAttribute('autocomplete')).toBe('off');
    expect(code.getAttribute('maxlength')).toBe('512');
    expect(code.getAttribute('spellcheck')).toBe('false');
    expect(getByLabelText(root, 'Plain').hasAttribute('maxlength')).toBe(false);
    expect(getByLabelText(root, 'Plain').hasAttribute('inputmode')).toBe(false);
    expect(getByLabelText(root, 'Count').getAttribute('inputmode')).toBe('numeric');
    expect(getByRole(root, 'button', 'Sort').getAttribute('aria-haspopup')).toBe('listbox');
    expect(getByRole(root, 'switch', 'Enable').getAttribute('aria-checked')).toBe('false');

    dispose();
  });

  it('renders layout primitives, toggles sections once-mounted actions, and handles icons', () => {
    const root = mount();
    const onAction = vi.fn<() => void>();
    const onRefresh = vi.fn<() => void>();

    const dispose = render(
      () => (
        <div>
          <AntigravityMark />

          <IconButton label="Refresh" onClick={onRefresh} turning={true}>
            <RefreshIcon />
          </IconButton>

          <IconButton label="Idle" onClick={onRefresh}>
            <RefreshIcon />
          </IconButton>

          <Section action={<Button label="Add" onClick={onAction} />} id="quota" title="Quota">
            <Card class="extra">
              <Meter label="Gemini 5h" tone="warning" value={75} />

              <Meter label="Default" value={120} />

              <FieldRow label="Version" mono={true} value="1.5.29" />

              <FieldRow label="Status" value="Active" />
            </Card>
          </Section>

          <Section defaultCollapsed={true} id="folded" title="Folded">
            <p>Hidden body</p>
          </Section>

          <SkeletonLines count={3} />
        </div>
      ),
      root,
    );

    // The action is mounted once, not once per read of `props.action`.
    expect(queryAllByRole(root, 'button', 'Add')).toHaveLength(1);

    expect(getByRole(root, 'progressbar', 'Default').getAttribute('aria-valuenow')).toBe('100');

    const toggle = getByRole(root, 'button', 'Quota');

    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    toggle.click();
    flush();

    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(root.textContent).not.toContain('1.5.29');
    expect(getByRole(root, 'button', 'Folded').getAttribute('aria-expanded')).toBe('false');
    expect(root.textContent).not.toContain('Hidden body');

    expect(getByRole(root, 'button', 'Refresh').getAttribute('aria-busy')).toBe('true');
    getByRole(root, 'button', 'Refresh').click();

    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(root.querySelectorAll(':scope .skeleton')).toHaveLength(3);

    dispose();
  });

  it('asks inline, focusing its Cancel button, and answers both ways', async () => {
    const root = mount();
    const onCancel = vi.fn<() => void>();
    const onConfirm = vi.fn<() => void>();

    const dispose = render(
      () => <ConfirmRow confirmLabel="Delete" message="Remove item?" onCancel={onCancel} onConfirm={onConfirm} />,
      root,
    );

    await settle();

    const row = getByRole(root, 'alert');

    expect(document.activeElement).toBe(getByRole(row, 'button', 'Cancel'));
    getByRole(row, 'button', 'Cancel').click();
    getByRole(row, 'button', 'Delete').click();
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);

    dispose();
  });

  it('announces outcomes with a text cue and the right live role', () => {
    const root = mount();
    const [feedback, setFeedback] = createSignal<ActionFeedback | null>(null);

    const dispose = render(() => <Outcome feedback={feedback()} />, root);

    expect(root.textContent).toBe('');

    setFeedback({ ok: true, text: 'Saved.' });
    flush();

    expect(getByRole(root, 'status', 'Done: Saved.')).toBeTruthy();

    setFeedback({ ok: false, text: 'Broken.' });
    flush();

    expect(getByRole(root, 'alert', 'Error: Broken.')).toBeTruthy();

    dispose();
  });

  it('shows a resource as skeleton, error banner, or content, keeping the last value after an error', () => {
    const root = mount();
    const [resource, setResource] = createSignal<ResourceState<{ readonly name: string }>>({ status: 'loading' });

    const dispose = render(
      () => (
        <ResourceView errorTitle="Thing unavailable" lines={2} resource={resource()}>
          {renderValue}
        </ResourceView>
      ),
      root,
    );

    expect(root.querySelectorAll('.skeleton')).toHaveLength(2);

    setResource({ error: 'Down', status: 'error' });
    flush();

    expect(root.textContent).toContain('Thing unavailable');
    expect(root.textContent).toContain('Down');
    expect(root.querySelectorAll('.skeleton')).toHaveLength(0);

    setResource({ status: 'ready', value: { name: 'First' } });
    flush();

    expect(root.textContent).toBe('First');

    setResource({ error: 'Down again', status: 'error', value: { name: 'First' } });
    flush();

    expect(root.textContent).toContain('Down again');
    expect(root.textContent).toContain('First');

    dispose();
  });
});
