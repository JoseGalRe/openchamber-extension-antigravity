import { appendFileSync } from 'node:fs';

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

const mode = process.env.FAKE_AGY ?? 'ok';
const args = process.argv.slice(2);
const slash = args[args.indexOf('--print') + 1] ?? '';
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

if (mode === 'slow') {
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
  print({ data: { remaining_credits: 0 }, name });
}
