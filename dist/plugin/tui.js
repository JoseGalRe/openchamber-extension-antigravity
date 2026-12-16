import { createElement, insert, setProp } from "@opentui/solid";
import { createSignal } from "solid-js";

/**
* The provider ID under which the models appear in OpenCode, as in `antigravity/gemini-4-neon`.
*/
const PROVIDER_ID = "antigravity";

/**
* The sidebar modes, for checking the option.
*/
const SIDEBAR_MODES = [
	"session",
	"always",
	"off"
];
/**
* The quota windows the TUI shows for each model group, in order: the ones OpenChamber's Antigravity Usage card shows.
*/
const USAGE_WINDOWS = ["5h", "weekly"];

/**
* The name the TUI gives the model groups other than Gemini, as OpenChamber's Usage card does.
*/
const OTHERS = "Others";
/**
* The name the TUI gives the Gemini model group.
*/
const GEMINI = "Gemini models";
/**
* The Gemini model group's name where room is short, as in the TUI's sidebar.
*/
const GEMINI_SHORT = "Gemini";
const MINUTE = 6e4;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
function isBucket(value) {
	return typeof value === "object" && value !== null && "id" in value && typeof value.id === "string" && "name" in value && typeof value.name === "string" && "window" in value && typeof value.window === "string" && (!("remaining" in value) || typeof value.remaining === "number") && (!("resetsAt" in value) || typeof value.resetsAt === "string");
}
function isGroup(value) {
	return typeof value === "object" && value !== null && "name" in value && typeof value.name === "string" && "buckets" in value && Array.isArray(value.buckets) && value.buckets.every(isBucket);
}
/**
* Whether the `antigravity` RPC's `usage` answered a `UsageSnapshot`: the client types its output as `unknown`.
*
* @param value What `client.rpc(USAGE_RPC).usage` resolved to.
*
* @returns `true` when it has the groups and limits `formatUsage` reads.
*/
function isUsageSnapshot(value) {
	return typeof value === "object" && value !== null && "readAt" in value && typeof value.readAt === "number" && "groups" in value && Array.isArray(value.groups) && value.groups.every(isGroup) && (!("session" in value) || typeof value.session === "object" && value.session !== null && "used" in value.session && typeof value.session.used === "number" && value.session.used >= 0 && Number.isSafeInteger(value.session.used) && "size" in value.session && typeof value.session.size === "number" && value.session.size > 0 && Number.isSafeInteger(value.session.size) && "total" in value.session && typeof value.session.total === "number" && value.session.total >= 0 && Number.isSafeInteger(value.session.total));
}
function isGeminiGroup(group) {
	return group.buckets.some((bucket) => bucket.id.startsWith("gemini-"));
}
function duration(milliseconds) {
	const days = Math.floor(milliseconds / DAY);
	const hours = Math.floor(milliseconds % DAY / HOUR);
	const minutes = Math.ceil(milliseconds % HOUR / MINUTE);
	if (days > 0) return `${days}d ${hours}h`;
	return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}
function resetsIn(bucket, now) {
	const reset = Date.parse(bucket.resetsAt ?? "");
	return Number.isFinite(reset) && reset > now ? duration(reset - now) : void 0;
}
/**
* The quota as table rows, the way OpenChamber's Antigravity Usage card shows it: the Gemini group's 5-hour and weekly
* windows first, then each other group (Claude and GPT) as `Others`. A window not used yet has no reset.
*
* @param snapshot The quota the `antigravity` RPC answered.
* @param now The current time in milliseconds since the epoch, to say when each window resets.
*
* @returns One row per group and window, in order; none when `agy` reported no 5h or weekly window.
*/
function usageRows(snapshot, now) {
	const groups = snapshot.groups.toSorted((left, right) => Number(isGeminiGroup(right)) - Number(isGeminiGroup(left)));
	const width = Math.max(...USAGE_WINDOWS.map((window) => window.length));
	const rows = [];
	let others = false;
	if (snapshot.session) {
		const { used, size, total } = snapshot.session;
		rows.push({
			category: "Session",
			title: "Context",
			description: `${used} / ${size} tokens`,
			footer: `${total} total tokens`,
			value: 0,
			label: "Context",
			detail: `${Math.round(100 * used / size)}% · ${total} total`
		});
	}
	for (const group of groups) {
		const buckets = USAGE_WINDOWS.flatMap((window) => group.buckets.find((bucket) => bucket.window === window) ?? []);
		if (buckets.length === 0) continue;
		let category = GEMINI;
		let short = GEMINI_SHORT;
		if (!isGeminiGroup(group)) {
			category = others ? group.name : OTHERS;
			short = category;
			others = true;
		}
		for (const bucket of buckets) {
			const reset = resetsIn(bucket, now);
			const used = bucket.remaining === void 0 ? void 0 : `${Math.round(Math.min(100, Math.max(0, (1 - bucket.remaining) * 100)) * 10) / 10}%`;
			let footer = `resets in ${reset}`;
			if (reset === void 0) footer = used === void 0 ? "no reset time" : "not used yet";
			rows.push({
				category,
				title: bucket.window.padEnd(width),
				description: used === void 0 ? "quota info unavailable" : `${used} used`,
				footer,
				value: rows.length,
				label: `${short} ${bucket.window}`,
				detail: [used ?? "unavailable", ...reset === void 0 ? [] : [reset]].join(" · ")
			});
		}
	}
	return rows;
}
/**
* Reads the plugin option `sidebar`.
*
* @param value The option as OpenCode passes it; `undefined` when it is not set.
*
* @returns The mode, `session` when the option is not set.
*/
function readSidebarMode(value) {
	if (value === void 0) return "session";
	const mode = SIDEBAR_MODES.find((candidate) => candidate === value);
	if (mode === void 0) throw new Error("The antigravity plugin option `sidebar` must be \"session\" (the default), \"always\" or \"off\"");
	return mode;
}
/**
* What the palette's toggle stores: it hides a shown section and shows a hidden one the way the option would, or as
* `session` when the option is `off`. A mode equal to the option stores nothing, so the option rules again.
*
* @param current The mode in effect: the stored one, else the option.
* @param option The plugin option `sidebar`.
*
* @returns The mode to store, or `null` to follow the option.
*/
function toggleSidebarMode(current, option) {
	let next = "off";
	if (current === "off") next = option === "off" ? "session" : option;
	return next === option ? null : next;
}
/**
* Whether a session has used a provider: its selected model, or the model of any of its messages, is one of its.
*
* @param providerID The provider, such as `antigravity`.
* @param session The session, or `undefined` while the TUI has not loaded it.
* @param messages The session's messages, or `undefined` while the TUI has not loaded them.
*
* @returns `true` when the session or one of its messages names the provider.
*/
function usedProvider(providerID, session, messages) {
	return session?.model?.providerID === providerID || (messages ?? []).some((message) => message.model?.providerID === providerID);
}
/**
* Why the quota could not be read, for the user: `agy`'s own reason when the RPC answered `unavailable`.
*
* @param error What `client.rpc(USAGE_RPC).usage` rejected with: `{ type, message, data }` for an RPC error.
*
* @returns The reason.
*/
function formatUsageError(error) {
	if (typeof error !== "object" || error === null) return String(error);
	const reason = "data" in error && typeof error.data === "object" && error.data !== null && "reason" in error.data ? error.data.reason : void 0;
	if (typeof reason === "string") return reason;
	return "message" in error && typeof error.message === "string" ? error.message : JSON.stringify(error);
}

/**
* Only a direct response can include session data. The event schema accepts account data alone.
*/
const ACCOUNT_SCHEMA = {
	type: "object",
	properties: {
		readAt: { type: "number" },
		groups: {
			type: "array",
			items: {
				type: "object",
				properties: {
					name: { type: "string" },
					description: { type: "string" },
					buckets: {
						type: "array",
						items: {
							type: "object",
							properties: {
								id: { type: "string" },
								name: { type: "string" },
								window: { type: "string" },
								remaining: {
									type: "number",
									minimum: 0,
									maximum: 1
								},
								resetsAt: { type: "string" },
								description: { type: "string" }
							},
							required: [
								"id",
								"name",
								"window"
							],
							additionalProperties: false
						}
					}
				},
				required: ["name", "buckets"],
				additionalProperties: false
			}
		}
	},
	required: ["readAt", "groups"],
	additionalProperties: false
};
/**
* The `antigravity` RPC: see `UsageRpcDefinition`. Clients and the plugin's other parts call it as
* `client.rpc(USAGE_RPC).usage({})`.
*/
const USAGE_RPC = {
	id: "antigravity",
	methods: { usage: {
		input: {
			type: "object",
			properties: {
				refresh: { type: "boolean" },
				sessionID: {
					type: "string",
					minLength: 1
				}
			},
			additionalProperties: false
		},
		output: {
			...ACCOUNT_SCHEMA,
			properties: {
				...ACCOUNT_SCHEMA.properties,
				session: {
					type: "object",
					properties: {
						used: {
							type: "integer",
							minimum: 0
						},
						size: {
							type: "integer",
							minimum: 1
						},
						total: {
							type: "integer",
							minimum: 0
						}
					},
					required: [
						"used",
						"size",
						"total"
					],
					additionalProperties: false
				}
			}
		},
		errors: { unavailable: {
			type: "object",
			properties: { reason: { type: "string" } },
			required: ["reason"],
			additionalProperties: false
		} }
	} },
	events: { updated: { schema: ACCOUNT_SCHEMA } }
};

/**
* The title of the quota dialog and of the command that opens it.
*/
const TITLE = "Antigravity usage";
/**
* The heading of the quota's section in the session sidebar.
*/
const SIDEBAR_TITLE = "Antigravity";
/**
* An OpenTUI `<text>` with one line in it, as JSX would build `<text fg={color}>{content}</text>`.
*
* @param content The line.
* @param color A theme color, such as `context.theme.text.muted`.
* @param bold `true` to set the line in bold, as a section heading.
*
* @returns The element.
*/
function textNode(content, color, bold = false) {
	const text = createElement("text");
	setProp(text, "fg", color);
	if (bold) {
		const strong = createElement("b");
		insert(strong, content);
		insert(text, strong);
	} else insert(text, content);
	return text;
}
/**
* Registers the command `antigravity.usage` (palette and `/agy-usage`), which shows the quota as a table, a section of
* the session sidebar that keeps it in view, and the command `antigravity.sidebar`, which turns that section on or
* off. Both read the server part's `antigravity` RPC; the sidebar follows its `updated` event, sent after each turn,
* and stays empty while there is no quota to show. When it shows comes from the plugin option `sidebar`
* (`SidebarMode`), unless the toggle chose otherwise.
*
* @param context The TUI plugin context.
*
* @returns Stops following the `updated` event.
*/
function setup(context) {
	const option = readSidebarMode(context.options.sidebar);
	const location = context.location ?? context.data.location.default();
	const rpc = context.client.rpc(USAGE_RPC);
	const syncing = /* @__PURE__ */ new Set();
	const [rows, setRows] = createSignal([]);
	const [stored, updateStored] = context.storage.store("sidebar", { initial: { mode: null } });
	function sidebarMode() {
		return stored.mode ?? option;
	}
	function messagesOf(sessionID) {
		if (!syncing.has(sessionID)) {
			syncing.add(sessionID);
			context.data.session.message.sync(sessionID).catch(hide);
		}
		return context.data.session.message.list(sessionID);
	}
	function shownIn(sessionID) {
		const mode = sidebarMode();
		return mode === "always" || mode === "session" && usedProvider("antigravity", context.data.session.get(sessionID), messagesOf(sessionID));
	}
	function toggleMode(draft) {
		draft.mode = toggleSidebarMode(sidebarMode(), option);
	}
	async function toggleCallback() {
		await updateStored(toggleMode);
		context.ui.toast.show({ message: sidebarMode() === "off" ? "Antigravity sidebar hidden" : `Antigravity sidebar: ${sidebarMode()}` });
	}
	function show(snapshot) {
		setRows(isUsageSnapshot(snapshot) ? usageRows(snapshot, Date.now()) : []);
	}
	function hide() {
		setRows([]);
	}
	function updatedCallback(event) {
		show(event.data);
	}
	async function runCallback() {
		let message = "The quota came in an unknown shape.";
		try {
			const route = context.ui.router.current();
			const snapshot = await rpc.usage(route.type === "session" ? { sessionID: route.sessionID } : {}, { location });
			const options = isUsageSnapshot(snapshot) ? usageRows(snapshot, Date.now()) : [];
			setRows(options.filter((row) => row.category !== "Session"));
			if (options.length > 0) {
				await context.ui.dialog.select({
					title: TITLE,
					options
				});
				return;
			}
			if (isUsageSnapshot(snapshot)) message = "agy reported no quota.";
		} catch (error) {
			message = formatUsageError(error);
		}
		await context.ui.dialog.alert({
			title: TITLE,
			message
		});
	}
	function layerCallback() {
		return {
			mode: "global",
			commands: [{
				id: "antigravity.usage",
				title: TITLE,
				group: "Antigravity",
				palette: true,
				slash: { name: "agy-usage" },
				run: runCallback
			}, {
				id: "antigravity.sidebar",
				title: "Antigravity: toggle sidebar",
				group: "Antigravity",
				palette: true,
				run: toggleCallback
			}]
		};
	}
	function rowNode(row) {
		const line = createElement("box");
		setProp(line, "flexDirection", "row");
		setProp(line, "justifyContent", "space-between");
		insert(line, [textNode(row.label, context.theme.text.base), textNode(row.detail, context.theme.text.muted)]);
		return line;
	}
	function sidebarCallback(input) {
		const section = createElement("box");
		function sectionNodes() {
			const current = rows();
			if (current.length === 0 || !shownIn(input.sessionID)) return [];
			return [textNode(SIDEBAR_TITLE, context.theme.text.base, true), ...current.map(rowNode)];
		}
		insert(section, sectionNodes);
		return section;
	}
	rpc.usage({}, { location }).then(show, hide);
	context.ui.slot({
		append: "sidebar.content",
		render: sidebarCallback
	});
	context.keymap.layer(layerCallback);
	return rpc.events.on("updated", updatedCallback);
}
/**
* The OpenCode TUI plugin, the package's `./tui` export. A plain object, like the server part: `Plugin.define` only
* returns its argument, and a value import would bundle `@opencode/plugin/tui`. `@opentui/solid` and `solid-js` stay
* imports: OpenCode's TUI hands the plugin its own copies of them. The id is not the package name: the TUI stores the
* plugin's state under `plugin.<id>.<key>`, and refuses a segment with `@` or `/` (`Invalid storage segment`).
*/
const plugin = {
	id: "josegalre-opencode-plugin-antigravity-acp.tui",
	setup
};

export { plugin as default };