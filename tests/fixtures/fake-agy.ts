import { spawn } from 'node:child_process';
import { appendFileSync, closeSync } from 'node:fs';

const USAGE = {
  description: 'Within each group, models share a weekly limit and a 5-hour limit.',
  groups: [
    {
      buckets: [
        {
          id: 'gemini-weekly',
          name: 'Weekly Limit Remaining',
          remaining_fraction: 0.9905038475990295,
          reset_time: '2026-12-02T02:20:23Z',
          window: 'weekly',
        },
        {
          id: 'gemini-5h',
          name: 'Five Hour Limit Remaining',
          remaining_fraction: 0.9668623805046082,
          reset_time: '2026-11-25T20:26:43Z',
          window: '5h',
        },
      ],
      description: 'Models within this group: Gemini 4 Neon, Gemini 3.8 Flash',
      name: 'Gemini Models',
    },
    {
      buckets: [
        {
          id: '3p-weekly',
          name: 'Weekly Limit Remaining',
          remaining_fraction: 1,
          window: 'weekly',
        },
        {
          id: '3p-5h',
          name: 'Five Hour Limit Remaining',
          remaining_fraction: 1,
          window: '5h',
        },
      ],
      description: 'Models within this group: Claude Opus 5.5, Claude Sonnet 5.5',
      /**
       * As agy 1.5.27 lists a group not used yet: no `reset_time`.
       */
      name: 'Claude and GPT models',
    },
  ],
};

const COMMANDS = ['credits', 'help', 'usage'];

/**
 * `agy conversations list --limit 2` as agy 1.5.29 prints it.
 */
const CONVERSATIONS = [
  'Saved conversations: 134 (total 136.3 MB)',
  '',
  'ID                                    SIZE     MODIFIED          STATUS  TITLE',
  'c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08 16:57  idle    Review Code For GitHub',
  'db54e69c-0942-43fa-9977-b774cec29ad1  12.0 MB  2026-12-11 12:44  idle    Ideas Para Panel De Admin',
  '',
  'Showing 2 of 134 conversations (use --limit 0 to show all).',
  '',
].join('\n');

/**
 * `agy remote-control status` on stdout, as agy 1.5.29 prints it with the daemon stopped.
 */
const REMOTE_CONTROL_STATUS = [
  'Daemon status: inactive',
  'Instance name: not assigned yet; the daemon generates one on its first start.',
  '',
].join('\n');

/**
 * The log hint `agy remote-control status` prints apart from stdout.
 */
const REMOTE_CONTROL_LOGS = 'Check logs with: journalctl --user -u antigravity-cli-daemon.service -n 50\n';

/**
 * What `agy remote-control status` prints without `XDG_RUNTIME_DIR`, as under OpenChamber: it cannot reach the user bus.
 */
const REMOTE_CONTROL_NO_BUS = [
  'Daemon status: Failed to connect to user scope bus via local transport: $DBUS_SESSION_BUS_ADDRESS and',
  '$XDG_RUNTIME_DIR not defined (consider using --machine=<user>@.host --user to connect to bus of other user)\n',
].join(' ');

/**
 * The `Available subcommands:` block that ends `agy --help`: the names agy 1.5.29 lists, with shortened descriptions.
 */
const HELP_SUBCOMMANDS = [
  ['acp', 'Run as an Agent Client Protocol server'],
  ['agent', 'Manage agents'],
  ['agents', 'List agents'],
  ['changelog', 'Show the changelog'],
  ['conversations', 'Manage saved conversations'],
  ['help', 'Show help'],
  ['install', 'Install agy'],
  ['login', 'Sign in'],
  ['logout', 'Sign out'],
  ['mcp', 'Manage MCP servers'],
  ['mic-serve', 'Serve the microphone'],
  ['models', 'List available models'],
  ['plugin', 'Manage plugins'],
  ['plugins', 'List plugins'],
  ['remote-control', 'Manage the Remote Control daemon'],
  ['update', 'Update agy'],
  ['usage', 'Show quota usage'],
];

/**
 * `agy conversations clean --dry-run --older-than 14d` as agy 1.5.29 prints it (with a `ROLE` column).
 */
const CLEAN_DRY_RUN = [
  'Matched 43 conversation(s) to delete (20.0 MB on disk):',
  '  ID                                    SIZE      MODIFIED    ROLE  TITLE',
  '  4c160691-1f17-4c7f-874b-e54cae25880f  2.5 MB    2026-11-25  main  Google Translate App Troubleshooting',
  '  3e97158f-e4fd-4c52-af83-e4eb1080e165  384.0 KB  2026-11-24  main  (untitled)',
  '',
  'Dry run only; no changes made.',
  '',
].join('\n');

/**
 * `agy conversations compact --dry-run` as agy 1.5.29 prints it.
 */
const COMPACT_DRY_RUN = [
  'Matched 3 conversation(s) to compact (52.7 MB on disk):',
  '  ID                                    SIZE     MODIFIED    TITLE',
  '  c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08  Review Code For GitHub',
  'Originals are kept as backups in /home/someone/.gemini/antigravity-cli/conversations_precompact until you delete them.',
  '',
  'Dry run only; no changes made.',
  '',
].join('\n');

/**
 * `agy conversations compact --delete-backups --dry-run` with backups: NOT verified on a real agy, assumed in the
 * layout of the other dry runs (`FAKE_AGY=backups`).
 */
const BACKUPS_DRY_RUN = [
  'Matched 2 conversation(s) to delete backups of (41.7 MB on disk):',
  '  ID                                    SIZE     MODIFIED    TITLE',
  '  c19a9bfb-e005-4dbb-9908-c6fd17df0fef  29.7 MB  2026-12-08  Review Code For GitHub',
  '  db54e69c-0942-43fa-9977-b774cec29ad1  12.0 MB  2026-12-11  Ideas Para Panel De Admin',
  '',
  'Dry run only; no changes made.',
  '',
].join('\n');

/**
 * The modes whose `agy` has no `usage` subcommand: `--help` does not list it.
 */
const NO_NATIVE_USAGE_MODES: ReadonlySet<string> = new Set(['no-native-usage', 'no-usage']);

const SIGN_IN_URL = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=fake';

const mode = process.env.FAKE_AGY ?? 'ok';
const args = process.argv.slice(2);
const isPrint = args.includes('--print');
const [subcommand = '', action = ''] = args;

const isNativeUsage = !isPrint && subcommand === 'usage' && args.includes('--json') && !NO_NATIVE_USAGE_MODES.has(mode);
const slash = isPrint ? (args[args.indexOf('--print') + 1] ?? '') : (isNativeUsage ? '/usage' : '');
const name = slash.slice(1);

if (process.env.FAKE_AGY_LOG) {
  appendFileSync(process.env.FAKE_AGY_LOG, `${args.join(' ')}\n`);
}

type PrintProps = { data: unknown; name: string };

function print(command?: PrintProps): void {
  process.stdout.write(
    JSON.stringify({
      conversation_id: command ? '' : 'fake-conversation',
      response: command ? '' : `echo: ${slash}`,
      status: 'SUCCESS',
      usage: { total_tokens: command ? 0 : 12 },
      ...(command && { command }),
    }),
  );
}

function answer(text: string, code = 0): void {
  process.stdout.write(text);
  process.exitCode = code;
}

function fail(text: string): void {
  process.stderr.write(text);
  process.exitCode = 1;
}

function writeLater(text: string, delayMs: number): void {
  setTimeout(() => process.stdout.write(text), delayMs);
}

function startDaemon(): number | undefined {
  // Starts a process that inherits stdout and stderr and outlives this one, as a daemon launcher can. It keeps writing
  // after this process exits, so a closed pipe would kill it (EPIPE).
  const daemon = spawn(process.execPath, ['-e', String.raw`setInterval(() => process.stdout.write("tick\n"), 100)`], {
    detached: true,
    stdio: ['ignore', 'inherit', 'inherit'],
  });

  daemon.unref();

  if (process.env.FAKE_AGY_LOG) {
    appendFileSync(process.env.FAKE_AGY_LOG, `daemon-pid:${daemon.pid}\n`);
  }

  return daemon.pid;
}

function readCode(onCode: (code: string) => void): void {
  let received = '';

  process.stdin.setEncoding('utf8');

  process.stdin.on('data', (chunk: string) => {
    received += chunk;

    if (!received.includes('\n')) {
      return;
    }

    process.stdin.pause();
    onCode(received.trim());
  });
}

function checkCode(code: string): void {
  if (code === 'valid-code') {
    process.stdout.write('Signed in successfully.\n');
    process.exitCode = 0;
  } else {
    // Like a CLI that echoes what it got: the service must scrub it.
    const encoded = encodeURIComponent(code);

    // As typed, URL-encoded in lower case, and form-encoded (a space as `+`).
    process.stderr.write(`Invalid authorization code: ${code} (${encoded.toLowerCase()}, ${encoded.replaceAll('%20', '+')})\n`);
    process.exitCode = 1;
  }
}

function login(): void {
  switch (mode) {
    case 'login-daemon': {
      // Fails, leaving a daemon that holds its pipes: the login must still end.
      startDaemon();
      fail('OAuth service unavailable\n');

      return;
    }

    case 'login-fail': {
      fail('OAuth service unavailable\n');

      return;
    }

    case 'login-hang': {
      // Hangs once it has the code and ignores SIGTERM, so only SIGKILL stops it.
      process.on('SIGTERM', () => {});
      process.stdout.write(`${SIGN_IN_URL}\nPaste code: `);
      readCode(() => writeLater('never\n', 10_000));

      return;
    }

    case 'login-no-newline': {
      // Says something without a URL, pauses, then ends its output with Google's URL and nothing after it.
      process.stdout.write('Starting sign-in...\n');
      writeLater('Help: https://example.com/help\nSign in: https://accounts.google.com/o/oauth2/v2/auth?client_id=tail', 800);
      readCode(checkCode);

      return;
    }

    case 'login-no-stdin': {
      // Stops reading its input, so a code written later meets a closed pipe (EPIPE), and exits silently.
      process.stdout.write(`${SIGN_IN_URL}\n`);
      closeSync(0);

      setTimeout(() => {
        process.exitCode = 1;
      }, 400);

      return;
    }

    case 'login-other-url': {
      process.stdout.write('Docs: https://antigravity.google/docs.\n');
      writeLater(`Open "${SIGN_IN_URL}"\nPaste code: `, 50);
      readCode(checkCode);

      return;
    }

    case 'login-plain-url': {
      process.stdout.write('Open \u{1B}[4mhttps://example.com/device\u{1B}[0m\n');
      writeLater('Paste code: ', 50);
      readCode(checkCode);

      return;
    }

    case 'login-slow': {
      writeLater('never\n', 10_000);

      return;
    }

    case 'login-split': {
      // The URL arrives in two writes: the first half must not be taken for the whole URL.
      process.stdout.write('Open this URL in your browser:\nhttps://accounts.google.com/o/oauth2');
      writeLater('/v2/auth?client_id=split\nPaste code: ', 100);
      readCode(checkCode);

      return;
    }

    default: {
      process.stdout.write(`Open this URL in your browser:\n${SIGN_IN_URL}\nPaste code: `);
      readCode(checkCode);
    }
  }
}

function loginCommand(): void {
  if (args.includes('--no-browser')) {
    login();
  } else if (mode === 'signed-out') {
    answer('Not signed in.\n', 1);
  } else {
    answer('Signed in as someone@example.com (Google OAuth).\n');
  }
}

function subjectCommand(): void {
  // `agy mcp|plugin <action> … <name>`: list, or act on the last argument.
  if (subcommand === 'mcp') {
    answer(action === 'list' ? 'No MCP servers configured.\n' : `mcp ${action}: ${args.at(-1)}\n`);
  } else {
    answer(action === 'list' ? '[]\n' : `plugin ${action}: ${args.at(-1)}\n`);
  }
}

function compact(): void {
  const isDryRun = args.includes('--dry-run');
  const ids = args.slice(2).filter((arg) => !arg.startsWith('--'));

  if (args.includes('--delete-backups')) {
    if (mode === 'backups') {
      answer(isDryRun ? BACKUPS_DRY_RUN : 'Deleted 2 pre-compact backup(s).\n');
    } else {
      answer('No pre-compact backups found.\n');
    }
  } else if (args.includes('--undo')) {
    // As agy 1.5.29 with no id; what it prints when it restores is not verified.
    answer(ids.length === 0 ? 'Error: --undo needs the IDs of the conversations to restore\n' : `Restored ${ids.length} conversation(s).\n`);
  } else {
    answer(isDryRun ? COMPACT_DRY_RUN : 'Compacted 0 conversations.\n');
  }
}

function conversations(): void {
  if (action === 'list') {
    answer(CONVERSATIONS);
  } else if (action === 'clean') {
    const operands = args.slice(2).filter((arg) => arg !== '--yes' && arg !== '--dry-run');

    // As agy 1.5.29: no filter is an error printed with exit code 0.
    if (operands.length === 0) {
      answer('Error: specify at least one filter (--older-than, --keep-recent, --min-size, or conversation IDs)\n');
    } else {
      answer(args.includes('--dry-run') ? CLEAN_DRY_RUN : 'Deleted 1 conversation.\n');
    }
  } else {
    compact();
  }
}

function remoteControl(): void {
  if (action !== 'status') {
    answer(`Daemon ${action === 'start' ? 'started' : 'stopped'}.\n`);
  } else if (process.env.XDG_RUNTIME_DIR) {
    process.stderr.write(REMOTE_CONTROL_LOGS);
    answer(REMOTE_CONTROL_STATUS);
  } else {
    answer(REMOTE_CONTROL_NO_BUS);
  }
}

function native(): void {
  switch (subcommand) {
    case '--help': {
      const listed = HELP_SUBCOMMANDS.filter(([command]) => command !== 'usage' || !NO_NATIVE_USAGE_MODES.has(mode));
      const lines = listed.map(([command = '', description = '']) => `  ${command.padEnd(16)}${description}`);

      answer(`Usage: agy [options] [command]\n\nOptions:\n  --print <prompt>  Run one prompt\n\nAvailable subcommands:\n${lines.join('\n')}\n`);

      break;
    }

    case '--version': {
      answer('1.5.29\n');

      break;
    }

    case 'changelog': {
      answer('1.5.29:\n· Faster startup\n· Fixed a crash\n\n1.5.28:\n· Older change\n');

      break;
    }

    case 'conversations': {
      conversations();

      break;
    }

    case 'daemon': {
      answer(`daemon-pid:${startDaemon()}\n`);

      break;
    }

    case 'login': {
      loginCommand();

      break;
    }

    case 'logout': {
      answer('Signed out.\n');

      break;
    }

    case 'mcp':
    case 'plugin': {
      subjectCommand();

      break;
    }

    case 'models': {
      answer('Fetching available models...\ngemini-4-neon-high\tGemini 4 Neon (High)\ngemini-3-8-flash\tGemini 3.8 Flash\n');

      break;
    }

    case 'remote-control': {
      remoteControl();

      break;
    }

    case 'stubborn': {
      // Ignores SIGTERM, so only SIGKILL stops it.
      process.on('SIGTERM', () => {});

      if (process.env.FAKE_AGY_LOG) {
        appendFileSync(process.env.FAKE_AGY_LOG, `pid:${process.pid}\n`);
      }

      setTimeout(() => {}, 20_000);

      break;
    }

    case 'update': {
      answer('agy is up to date (1.5.29).\n');

      break;
    }

    default: {
      fail(`Error: unknown command "${subcommand}"\n`);
    }
  }
}

if (!isPrint && !isNativeUsage) {
  native();
} else if (mode === 'slow') {
  setTimeout(print, 10_000);
} else if (mode === 'error') {
  process.stderr.write('AGY_ERROR: {"short_error":"not signed in","status":"UNAUTHENTICATED"}\n');
  process.exitCode = 1;
} else if (mode === 'turn' || !COMMANDS.includes(name)) {
  print();
} else if (name === 'help') {
  const commands = mode === 'no-usage' ? COMMANDS.filter((command) => command !== 'usage') : COMMANDS;

  print({ data: { commands: commands.map((command) => ({ name: command })) }, name });
} else if (name === 'usage') {
  print({ data: USAGE, name });
} else {
  print({ data: { remaining_credits: 0, upgrade_uri: 'https://antigravity.google/g1-upgrade' }, name });
}
