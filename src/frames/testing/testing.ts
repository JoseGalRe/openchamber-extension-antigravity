import { render } from '@solidjs/web';

import type { Deferred, MountedView, ViewFactory } from './testing.types.ts';

/**
 * Waits for pending promises, effects, and short timers to settle.
 *
 * @returns A promise that resolves after 10 ms.
 */
export function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

function textOf(ids: string): string {
  let text = '';

  for (const id of ids.split(' ')) {
    const selector = `#${CSS.escape(id)}`;

    text += ` ${document.querySelector(selector)?.textContent ?? ''}`;
  }

  return text;
}

/**
 * The accessible name of an element, as far as the frames need it: `aria-label`, then `aria-labelledby`, then the
 * `<label>` that wraps an input, then the element's text.
 *
 * @param element Element to name.
 *
 * @returns The trimmed accessible name.
 */
export function accessibleName(element: Element): string {
  const label = element.getAttribute('aria-label');

  if (label) {
    return label.trim();
  }

  const labelledBy = element.getAttribute('aria-labelledby');

  if (labelledBy) {
    return textOf(labelledBy).trim();
  }

  const wrapping = element instanceof HTMLInputElement ? element.closest('label') : null;

  return (wrapping ?? element).textContent.trim();
}

function roleOf(element: Element): string {
  return element.getAttribute('role') ?? element.tagName.toLowerCase().replace(/^input$/u, 'textbox');
}

/**
 * All elements under `root` with `role` (explicit, or `button`/`textbox` for those tags) and, when given, accessible
 * name `name`.
 *
 * @param root Container to search.
 * @param role ARIA role to match.
 * @param name Exact accessible name to match; any name when omitted.
 *
 * @returns Matching elements, in document order.
 */
export function queryAllByRole(root: ParentNode, role: string, name?: string): HTMLElement[] {
  const found: HTMLElement[] = [];

  for (const element of root.querySelectorAll<HTMLElement>(':scope *')) {
    if (roleOf(element) === role && (name === undefined || accessibleName(element) === name)) {
      found.push(element);
    }
  }

  return found;
}

/**
 * The one element under `root` with `role` and, when given, accessible name `name`.
 *
 * @param root Container to search.
 * @param role ARIA role to match.
 * @param name Exact accessible name to match; any name when omitted.
 *
 * @returns The element.
 *
 * @throws {Error} When no element or more than one matches.
 */
export function getByRole(root: ParentNode, role: string, name?: string): HTMLElement {
  const found = queryAllByRole(root, role, name);
  const [first] = found;

  if (first === undefined || found.length !== 1) {
    throw new Error(`Expected one ${role} named "${String(name)}", found ${found.length}.`);
  }

  return first;
}

/**
 * The text input under `root` whose accessible name is `name`.
 *
 * @param root Container to search.
 * @param name Exact accessible name to match.
 * @param role Role of the input: `textbox`, or `searchbox` for a search field.
 *
 * @returns The input.
 *
 * @throws {Error} When no input or more than one matches, or the match is not an input.
 */
export function getByLabelText(root: ParentNode, name: string, role = 'textbox'): HTMLInputElement {
  const element = getByRole(root, role, name);

  if (!(element instanceof HTMLInputElement)) {
    throw new TypeError(`"${name}" is not an input.`);
  }

  return element;
}

/**
 * Replaces an input's value as typing does, firing `input`, and waits for the write to settle: Solid batches writes,
 * so a click right after would still read the old value.
 *
 * @param input Input to type into.
 * @param value New value.
 *
 * @returns A promise that settles after the write is applied.
 */
export async function typeInto(input: HTMLInputElement, value: string): Promise<void> {
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await flush();
}

/**
 * Opens the select named `selectName` and picks its option labelled `optionLabel`.
 *
 * @param root Container of the select.
 * @param selectName Accessible name of the select.
 * @param optionLabel Visible label of the option.
 *
 * @returns A promise that settles after the choice is applied.
 */
export async function chooseOption(root: ParentNode, selectName: string, optionLabel: string): Promise<void> {
  getByRole(root, 'button', selectName).click();
  await flush();

  getByRole(document.body, 'option', optionLabel).click();
  await flush();
}

/**
 * A promise settled by hand.
 *
 * @returns The promise and its `resolve`.
 */
export function deferred<T>(): Deferred<T> {
  const { promise, resolve } = Promise.withResolvers<T>();

  return { promise, resolve };
}

/**
 * Renders `view` into a new container attached to `document.body`, so focus and ids resolve as in a frame.
 *
 * @param view The view to render.
 *
 * @returns The container and the view's `dispose`.
 */
export function mountView(view: ViewFactory): MountedView {
  const root = document.createElement('div');

  document.body.append(root);

  return { dispose: render(view, root), root };
}
