import packageJson from '../package.json' with { type: 'json' };

import { agyEnvironment, findAgy, findUserRuntimeDir, runAgy, runAgyArgs, startAgyLogin } from './agy/cli/cli.ts';
import { createAgyClient } from './agy/commands/commands.ts';
import { createHelpProbe, createUsageReader } from './agy/usage/usage.ts';
import { checkGlobalOpenCodePlugin } from './openchamber/global-plugin/global-plugin.ts';
import { createService } from './openchamber/service/service.ts';
import { usageCard } from './openchamber/usage-card/usage-card.ts';

import type { AgyBinary, AgyRun } from './agy/cli/cli.types.ts';

/**
 * `OPENCHAMBER_SERVICE_PORT`: the loopback port OpenChamber gave the Service.
 */
const port = Number(process.env.OPENCHAMBER_SERVICE_PORT || 0);

/**
 * The environment `agy` runs with: the Service's, plus the systemd user runtime folder OpenChamber does not hand it, so
 * `agy remote-control` reaches the user bus.
 */
const agyEnv = agyEnvironment(process.env, await findUserRuntimeDir(process.platform, process.getuid?.()));

/**
 * Finds `agy` on the Service's `PATH` or in `~/.local/bin`.
 *
 * @returns The executable, or `null`.
 */
function locate(): Promise<AgyBinary | null> {
  return findAgy(process.env);
}

/**
 * Runs one slash command in print mode with `agyEnv`.
 *
 * @param binary The executable.
 * @param slash The slash command.
 * @param timeoutMs The time limit, in milliseconds.
 *
 * @returns How the run ended.
 */
function runPrint(binary: AgyBinary, slash: string, timeoutMs: number): Promise<AgyRun> {
  return runAgy(binary, slash, timeoutMs, agyEnv);
}

/**
 * Runs a native subcommand with `agyEnv`, for the usage reader (`--help`, `usage --json`) and the client.
 *
 * @param binary The executable.
 * @param args The subcommand arguments.
 * @param timeoutMs The time limit, in milliseconds.
 *
 * @returns How the run ended.
 */
function runArgs(binary: AgyBinary, args: readonly string[], timeoutMs: number): Promise<AgyRun> {
  return runAgyArgs(binary, args, timeoutMs, agyEnv);
}

/**
 * The `/help` Probe the usage reader and the `/credits` read share: `/help` runs once per `agy` build.
 */
const probe = createHelpProbe(runPrint);

/**
 * The usage reader behind the Usage card and the account snapshot: `agy usage --json` when `agy --help` lists it, else
 * `/usage` after `/help`.
 */
const readUsage = createUsageReader({ locate, probe, run: runPrint, runArgs });

/**
 * The `agy` CLI client behind the Panel and Work Status routes.
 */
const client = createAgyClient({
  bundledPluginVersion: packageJson.devDependencies['@josegalre/opencode-plugin-antigravity-acp'],
  checkGlobalPlugin: () => checkGlobalOpenCodePlugin(process.env),
  extensionVersion: packageJson.version,
  locate,
  probe,
  readUsage,
  runArgs,
  runPrint,
  startLogin: (binary) => startAgyLogin(binary, agyEnv),
});

/**
 * The Service's HTTP server.
 */
const server = createService({
  client,
  readCard: async () => usageCard(await readUsage()),
  token: process.env.OPENCHAMBER_SERVICE_TOKEN ?? '',
});

/**
 * Stops a sign-in in progress and closes the server.
 */
function onSignal(): void {
  client.cancelLogin();
  server.close();
  server.closeAllConnections();
}

server.on('error', (error) => {
  throw new Error(`[antigravity]: Failed to start the service: ${error.message}`, { cause: error });
});

server.listen(port, '127.0.0.1', () => process.stdout.write(`[antigravity] listening on 127.0.0.1:${port}\n`));

process.once('SIGTERM', onSignal);
process.once('SIGINT', onSignal);
