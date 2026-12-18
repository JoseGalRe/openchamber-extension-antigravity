import packageJson from '#root/package.json' with { type: 'json' };

import { agyEnvironment, findAgy, findUserRuntimeDir, runAgy, runAgyArgs, startAgyLogin } from './agy/cli/cli.ts';
import { createAgyClient } from './agy/commands/commands.ts';
import { createHelpProbe, createUsageReader, shareNativeHelp } from './agy/usage/usage.ts';
import { checkGlobalOpenCodePlugin } from './openchamber/global-plugin/global-plugin.ts';
import { createService } from './openchamber/service/service.ts';
import { usageCard } from './openchamber/usage-card/usage-card.ts';

import type { ArgsRunner, PrintRunner } from './agy/usage/usage.types.ts';

/**
 * `OPENCHAMBER_SERVICE_PORT`: the loopback port OpenChamber gave the Service.
 */
const port = Number(process.env.OPENCHAMBER_SERVICE_PORT || 0);

/**
 * The environment `agy` runs with: the Service's, plus the systemd user runtime folder OpenChamber does not hand it, so
 * `agy remote-control` reaches the user bus.
 */
const agyEnv = agyEnvironment(process.env, await findUserRuntimeDir(process.platform, process.getuid?.()));

const locate = () => findAgy(process.env);
const runPrint: PrintRunner = (binary, slash, timeoutMs) => runAgy(binary, slash, timeoutMs, agyEnv);
const runArgs: ArgsRunner = shareNativeHelp((binary, args, timeoutMs) => runAgyArgs(binary, args, timeoutMs, agyEnv));

/**
 * The `/help` Probe the usage reader and the `/credits` read share: `/help` runs once per `agy` build.
 */
const probe = createHelpProbe(runPrint);

/**
 * The usage reader behind the Usage card and the account snapshot: `agy usage --json` when `agy --help` lists it, else
 * `/usage` after `/help`.
 */
const usage = createUsageReader({ locate, probe, run: runPrint, runArgs });

/**
 * The `agy` CLI client behind the Panel and Work Status routes.
 */
const client = createAgyClient({
  bundledPluginVersion: packageJson.devDependencies['@josegalre/opencode-plugin-antigravity-acp'],
  checkGlobalPlugin: () => checkGlobalOpenCodePlugin(process.env),
  extensionVersion: packageJson.version,
  locate,
  probe,
  runArgs,
  runPrint,
  startLogin: (binary) => startAgyLogin(binary, agyEnv),
  usage,
});

/**
 * The Service's HTTP server.
 */
const server = createService({
  client,
  readCard: async (locale) => usageCard(await usage.get(), locale),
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
