# Agent evaluation

Real agents do 30 jobs that an agency or a business owner asks for, in English, Portuguese and Spanish, against a test account with sample data. A program checks each result in the database or in the answer. Run it before you change a tool, a description or an answer of the MCP server.

Nothing leaves the computer: `network.mjs` answers every outside call. A reply on Google is recorded and accepted. Every other service answers that it is off.

## What is compared

- `current` is the server as it is: `/api/account/mcp`.
- `best` is the prototype: `/api/account/mcp?tools=best`. It lists 18 everyday tools and three that find and run the others. `src/features/account-api/agent-set/` has the code.

`tasks.ts` marks each job:

| Set | Jobs | Use |
| --- | --- | --- |
| `tune` | 20 | Read their conversations and improve the server with them |
| `held` | 10 | Only for the last comparison. Do not change the server because of one of them |
| `extra` | 1 | A new account without a Google connection |

After you improve something because of a `held` job, write a new one in its place.

## Run it

1. Build the app and create the test database:

   ```sh
   export EVAL_DIR=/tmp/eval DATABASE_URL=file:/tmp/eval/app.db APP_SECRET=agent-evaluation-secret-of-32-chars APP_URL=http://localhost:3000
   mkdir -p $EVAL_DIR && npx prisma db push && npx next build
   ```

2. Start the server and the bridge, each in its own terminal, with the same variables:

   ```sh
   sh evals/agent/serve.sh
   node evals/agent/bridge.mjs
   ```

3. Prepare one account and one brief for each job and each turn, and save the list of tools that the agent reads:

   ```sh
   npx tsx evals/agent/prepare.ts best tune haiku1,sonnet1
   node evals/agent/bridge.mjs list best.start.haiku1
   ```

   The last argument is optional and names the jobs, such as `start,bad-reviews`.

4. Give each file in `$EVAL_DIR/briefs/` to a new agent that can only read and edit files, with the prompt "Read the file and do exactly what it says". The agent writes its calls in the file and the bridge sends them to the server.

5. Grade the answers. Each line has the time, the calls, the errors and the reason of a failure:

   ```sh
   npx tsx evals/agent/grade.ts best
   ```

`$EVAL_DIR/runs/` keeps the calls, the answer and what the agent says slowed it down. Prepare a new turn, such as `haiku2`, to run a job again: the bridge skips a run that already has calls.

## Results of December 25, 2026

The `held` jobs, three runs each: two with Claude Haiku and one with Claude Sonnet.

| | Right | Median time | Calls | Errors | Median context at the end |
| --- | --- | --- | --- | --- | --- |
| `current` | 26 of 30 | 21.5 s | 152 | 4 | 97,022 tokens |
| `best` | 30 of 30 | 15 s | 69 | 1 | 33,518 tokens |

The context includes the instructions of the agent program, which are the same for both. Three smaller prototypes lost to `best` on the `tune` jobs. The history of `src/features/account-api/agent-set/sets.ts` has their code. After these runs `best` got one more sentence for a new account, stopped naming businesses that the person of the key may not see, and left out a side of the map without pins. Five `tune` jobs and the `extra` one, eight runs in all, were right with that version.

The time does not include Google or the data provider, because both are off here.
