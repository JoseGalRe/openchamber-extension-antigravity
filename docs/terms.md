# Antigravity access through OpenChamber

Reviewed 2026-12-12 against the [Antigravity additional terms](https://antigravity.google/terms/), the
[FAQ](https://antigravity.google/docs/faq/) and the extension's default configuration. This is our interpretation
for an individual subscription, not approval from Google. For Gemini for business or Google Cloud, check the
agreement accepted by your administrator. The [Google terms](https://policies.google.com/terms) also apply to
personal use.

## Who runs the agent?

Section 6 permits running the unmodified Antigravity agent through supported interfaces. Examples include
third-party UIs over ACP, calling the agent as a tool or subagent, headless CLI use, MCP and supported prompt
extensions. The same section prohibits using Antigravity credentials or entitlements directly outside its
runtime, modifying or bypassing the runtime, turning it into a raw model proxy for an external agent loop or
inference service, and sharing, pooling or reselling individual access.

OpenCode calls the integration a provider. The important distinction is what happens after a message arrives:

1. The published [plugin](https://github.com/JoseGalRe/opencode-plugin-antigravity-acp#how-it-works) sends the new
   user input to a session in `agy acp`. The CLI owns the conversation and decides what to do next.
2. `agy` can use its own tools or request an OpenCode tool through MCP. OpenCode applies its permissions to that
   tool. Its result goes back to the same waiting ACP turn, not into a new model prompt.
3. The plugin uses the prompt extension only when the agent advertises it. It does not replace the agent's
   instructions with OpenCode's system prompt or replay OpenCode's history as instructions.

The plugin accepts interactive turns by default. **Allow subagents** also permits delegated tasks through `agy acp`.
The plugin refuses background generation, keeps automatic compaction local and uses the agent's own `/compact` on manual
compaction. A scheduler can submit a message indistinguishable from a user's. Do not target this provider from
scheduled jobs or other automated loops. See the [plugin's rules](https://github.com/JoseGalRe/opencode-plugin-antigravity-acp/blob/main/docs/terms.md).

## How can I prefer editor tools?

Section 6 and the [FAQ](https://antigravity.google/docs/faq/) permit supported prompt extensions and
[MCP servers](https://antigravity.google/docs/mcp/). Neither prescribes a tool order. Our reading is that an
advisory preference is compatible with that model: `agy` still plans, selects the tool and interprets the result.
It is not a Google endorsement of a particular tool or plugin. Do not retry a refusal through a different tool.

For a current conversation, try this as part of your own request:

> Prefer suitable editor tools when offered. For large local documents, reuse an index or index once and
> search for relevant excerpts. Use private forms for secrets, rendered previews for visual choices and the
> editor's question form for decisions. Choose the tools yourself and respect denials.

- **Discovery.** The bridge offers the tools OpenCode provides for that session, subject to exclusions. A direct
  tool appears as `mcp_opencode_<tool>` (sometimes with a session hash). Code Mode's `execute` has a separate
  catalog. Tools hidden by session policy or absent when the server starts may not appear. Try a new conversation
  after enabling a tool. The plugin does not forward OpenCode's system prompt, including tool-use instructions.
- **Context Mode.** When offered directly, `ctx_index` and `ctx_search` can index an authorized local document
  and retrieve excerpts by source. Reuse the source ID. Keep secrets and unrelated conversation history out of the
  index. This does not change `agy`'s context limit or compaction. The index belongs to Context Mode.
- **Private input and rendering.** When available, `openchamber_secret` collects values in a private form; use
  placeholders in the request, never literal credentials in chat or tool arguments. Use `openchamber_render` for
  previews or richer choices. A waiting MCP call can time out after three minutes. Do not assume that a timeout
  means an action did not run.
- **Questions.** From ACP plugin 0.14.0, `agy`'s own `ask_question` can open OpenCode's `question` form through
  ACP elicitation without the MCP timeout. Older bundles lack this adapter. For a simple visual choice, ask for
  labeled previews without `awaitAnswer`, then a separate `ask_question` with those labels. This lets the render
  call finish before the decision. The plugin expires parked turns after an hour. The default bridge keeps file,
  terminal and web operations native. OpenCode checks bridged calls under its own permissions.

Check **Diagnostics** for the bundled version and global overrides. A new default prompt in the plugin source
only takes effect after installing a release containing it and starting a new ACP session. An existing session
keeps its original note. `toolsPromptMode` controls the plugin's note, not `agy`'s own system instructions.
See [Custom instructions](../README.md#custom-instructions) for the modes and the user's responsibility.

## Who authenticates?

The [manual CLI flow](https://antigravity.google/docs/install/?tab=cli) has the user open a URL from `agy` and
paste Google's answer back into the terminal. The panel provides those same input and output controls, including
when OpenChamber runs on a remote machine:

- The service starts `agy login --no-browser`. The CLI prints the authorization URL. The browser handles Google
  sign-in; the extension never asks for a Google password.
- The panel sends the one-time authorization code through the host's service channel to `POST /login/code`.
  The service validates it, writes it to that process's stdin and temporarily keeps it in memory to remove it
  from any failure message, including URL-encoded echoes. It clears that reference when the process finishes.
  The extension neither logs nor persists the code.
- Only `agy` redeems the code and manages access and refresh tokens. The service checks `agy login --status`
  and calls `agy logout` on request. Neither the extension nor the plugin reads token files or calls Google's
  private endpoints. The local service's bearer token belongs to OpenChamber and is removed from `agy`'s environment.

We interpret the panel as a terminal interface because it relays the code to the process that requested it.
Google documents the CLI flow but does not explicitly approve this particular relay. Signing in directly with
`agy login` on the host avoids passing the code through the panel.

## Quota, models and data

Device preferences contain only booleans indicating whether individual sections are collapsed.

The panel checks for new CLI releases automatically. See [Release checks](../README.md#terms-and-privacy) for the
public GitHub request, its timing and what it sends. Installing an update requires confirmation and uses `agy update`.

The service uses the [CLI's scripting interface](https://antigravity.google/docs/cli/reference/) for quota and
management. Listing a model or showing its quota does not select it. The bundled plugin defaults to Gemini.
A [November forum reply](https://discuss.ai.google.dev/t/197131/3) limited general ACP clients to Gemini, while
the [current ACP guide](https://antigravity.google/docs/ide/extensions/acp/) says every client receives the
models available to the account. Catalog visibility alone does not settle permission. Section 8 applies the
selected third-party model's own terms. A separate global plugin configured with `models: "all"` changes the
default and takes precedence over the bundled copy.

Local management does not mean offline inference. `agy` communicates with Google. Sections 3–5 describe
interaction data, telemetry, retention and user responsibility for agent actions. Only connect tools and
workspaces the agent may access. These statements describe this extension, not other providers installed on
the same host.

## Enforcement and branding

Google distinguishes [delegating a task from using a model gateway](https://discuss.ai.google.dev/t/208315).
On [2026-12-08](https://discuss.ai.google.dev/t/210892/2), support confirmed the permitted interfaces in response
to a suspension report about a different OpenCode plugin. It did not identify the trigger or approve that plugin.
Section 6 says a violation may suspend Antigravity access, with an appeal path, without affecting the broader
Google account. There is no guarantee against a suspension.

Permission to integrate does not grant permission to present a community extension as a Google product. The
README identifies the project as independent. Check [Google's product compatibility guidance](https://partnermarketinghub.withgoogle.com/brands/google/use-cases/product-co-branding/)
and [icon guidance](https://partnermarketinghub.withgoogle.com/brands/google/branding-guidelines/how-to-show-googles-brand/)
separately: identifying the connected service and using its mark as the extension's own identity are different uses.
