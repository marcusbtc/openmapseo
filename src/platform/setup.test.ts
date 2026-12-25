import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chownSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../", import.meta.url));
const SECRET = "keep-this-secret_0123456789abcdef";
const POSTGRES = "postgresql://postgres.ref:pass@db.example.com:5432/postgres";
const IN_USE = `\uFEFF# My install
DATABASE_URL="${POSTGRES}" # main database

export APP_SECRET='${SECRET}' # never change
APP_URL = https://seo.example.com
GOOGLE_OAUTH_CLIENT_ID="google-id"
  CRON_SECRET=cron   # crontab
BILLING=off
lower_case='kept'
NOTE="two
APP_URL=lines"
# APP_URL="https://old.example.com"
`;

const folders: string[] = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function install(files: Record<string, string | Buffer> = {}): string {
  const folder = mkdtempSync(path.join(tmpdir(), "setup-"));
  folders.push(folder);
  cpSync(path.join(root, "scripts"), path.join(folder, "scripts"), { recursive: true });
  cpSync(path.join(root, "src/platform/db/database-url.mjs"), path.join(folder, "src/platform/db/database-url.mjs"));
  writeFileSync(path.join(folder, "scripts/db.mjs"), 'import { writeFileSync } from "node:fs";\nwriteFileSync("database.txt", process.env.DATABASE_URL);\n');
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true });
    writeFileSync(path.join(folder, name), content);
  }
  return folder;
}

const read = (folder: string, name = ".env") => readFileSync(path.join(folder, name), "utf8");
const permissions = (folder: string) => (statSync(path.join(folder, ".env")).mode & 0o777).toString(8);

type Answers = Record<string, string | string[] | (() => void)>;

function setup(folder: string, answers: Answers = {}, env: Record<string, string> = {}): Promise<{ code: number | null; output: string }> {
  const left = Object.fromEntries(Object.entries(answers).map(([question, answer]) => [question, [answer].flat()]));
  const answerTo = (question: string) => {
    const asked = Object.keys(left).find((text) => question.includes(text));
    const answer = asked && left[asked]!.shift();
    if (typeof answer === "function") answer();
    return typeof answer === "string" ? answer : "";
  };
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["scripts/setup.mjs"], {
      cwd: folder,
      env: { NODE_ENV: "test", PATH: process.env.PATH, ...env },
      signal: AbortSignal.timeout(30_000),
    });
    let output = "";
    let answered = 0;
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
      const question = output.slice(answered);
      if (!question.endsWith(": ")) return;
      answered = output.length;
      child.stdin.write(`${answerTo(question)}\n`);
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => (output += chunk));
    child.on("error", reject).on("close", (code) => resolve({ code, output }));
  });
}

async function finished(folder: string, answers?: Answers, env?: Record<string, string>): Promise<string> {
  const { code, output } = await setup(folder, answers, env);
  assert.equal(code, 0, output);
  return output;
}

async function refused(folder: string, answers?: Answers): Promise<string> {
  const before = existsSync(path.join(folder, ".env")) ? readFileSync(path.join(folder, ".env")) : null;
  const { code, output } = await setup(folder, answers);
  assert.equal(code, 1, output);
  assert.match(output, /Nothing was written/);
  assert.ok(!output.includes(SECRET), "the message shows the secret");
  if (before) assert.deepEqual(readFileSync(path.join(folder, ".env")), before);
  else assert.ok(!existsSync(path.join(folder, ".env")));
  assert.ok(!existsSync(path.join(folder, "database.txt")), "the database was created");
  return output;
}

describe("npm run setup on a new install", () => {
  it("writes the three values in a file that only its owner can read", async () => {
    const folder = install();
    await finished(folder, { "Public address": "https://seo.example.com" });
    assert.match(read(folder), /^# Written by npm run setup\. Do not commit this file\.\nDATABASE_URL="file:\.\/dados\/app\.db"\nAPP_SECRET="[\w-]{32}"\nAPP_URL="https:\/\/seo\.example\.com"\n$/);
    assert.equal(permissions(folder), "600");
    assert.equal(read(folder, "database.txt"), "file:./dados/app.db");
    assert.deepEqual(readdirSync(folder).sort(), [".env", "database.txt", "scripts", "src"]);
  });

  it("fills in a copy of .env.example without moving a line", async () => {
    const example = readFileSync(path.join(root, ".env.example"), "utf8");
    const folder = install({ ".env": example });
    await finished(folder, { Choose: "2", DATABASE_URL: POSTGRES });
    const [, secret] = read(folder).match(/^APP_SECRET="([\w-]{32})"$/m) ?? [];
    assert.ok(secret);
    assert.equal(read(folder), example.replace('DATABASE_URL="file:./dados/app.db"', `DATABASE_URL="${POSTGRES}"`).replace('APP_SECRET=""', `APP_SECRET="${secret}"`));
    assert.equal(read(folder, "database.txt"), POSTGRES);
  });

  it("makes another secret for each install", async () => {
    const [one, two] = [install(), install()];
    await Promise.all([finished(one), finished(two)]);
    assert.notEqual(read(one), read(two));
  });
});

describe("npm run setup on an install that has a .env", () => {
  it("keeps the file as it is when the person accepts every current value", async () => {
    const folder = install({ ".env": IN_USE });
    await finished(folder);
    assert.equal(read(folder), IN_USE);
    assert.equal(permissions(folder), "600");
    assert.equal(read(folder, "database.txt"), POSTGRES);
  });

  it("changes only the value that the person typed", async () => {
    const folder = install({ ".env": IN_USE });
    await finished(folder, { "Public address": "https://new.example.com" });
    assert.equal(read(folder), IN_USE.replace("https://seo.example.com", '"https://new.example.com"'));
  });

  it("changes the last line of a name that is there twice, because the app reads that one", async () => {
    const folder = install({ ".env": `APP_URL=https://one.example.com\r\nAPP_SECRET=${SECRET}\r\nAPP_URL=https://two.example.com\r\n` });
    const output = await finished(folder, { "Public address": "https://new.example.com" });
    assert.match(output, /\[https:\/\/two\.example\.com\]/);
    assert.equal(read(folder), `APP_URL=https://one.example.com\r\nAPP_SECRET=${SECRET}\r\nAPP_URL="https://new.example.com"\r\nDATABASE_URL="file:./dados/app.db"\r\n`);
  });

  it("adds a value that is missing after the last line", async () => {
    const folder = install({ ".env": `APP_SECRET=${SECRET}\nBILLING=off` });
    await finished(folder);
    assert.equal(read(folder), `APP_SECRET=${SECRET}\nBILLING=off\nDATABASE_URL="file:./dados/app.db"\nAPP_URL="http://localhost:3000"\n`);
  });

  it("keeps the address of another SQLite file", async () => {
    const text = `DATABASE_URL='file:/data/my app.db'\nAPP_SECRET=${SECRET}\nAPP_URL=https://seo.example.com\n`;
    const folder = install({ ".env": text });
    await finished(folder, { Choose: "1" });
    assert.equal(read(folder), text);
    assert.equal(read(folder, "database.txt"), "file:/data/my app.db");
  });

  it("changes the database only after the answer 1 or 2", async () => {
    const folder = install({ ".env": IN_USE });
    await finished(folder, { Choose: ["3", "sqlite", "1"] });
    assert.equal(read(folder), IN_USE.replace(POSTGRES, "file:./dados/app.db"));
  });

  it("asks for the database again when the current address is of neither kind", async () => {
    const text = `DATABASE_URL=mysql://db.example.com/app\nAPP_SECRET=${SECRET}\nAPP_URL=https://seo.example.com\n`;
    const folder = install({ ".env": text });
    await finished(folder, { Choose: ["", "2"], DATABASE_URL: POSTGRES });
    assert.equal(read(folder), text.replace("mysql://db.example.com/app", `"${POSTGRES}"`));
  });

  it("keeps the link when .env is a symbolic link", async () => {
    const folder = install({ "shared/env": `APP_SECRET=${SECRET}\n` });
    symlinkSync(path.join("shared", "env"), path.join(folder, ".env"));
    await finished(folder);
    assert.ok(lstatSync(path.join(folder, ".env")).isSymbolicLink());
    assert.match(read(folder, "shared/env"), new RegExp(`^APP_SECRET=${SECRET}\nDATABASE_URL=`));
    assert.equal(permissions(folder), "600");
    assert.deepEqual(readdirSync(path.join(folder, "shared")), ["env"]);
  });

  it("keeps the owner of .env when root runs it", { skip: process.getuid?.() !== 0 }, async () => {
    const folder = install({ ".env": `APP_SECRET=${SECRET}\n` });
    chownSync(path.join(folder, ".env"), 1234, 1234);
    await finished(folder);
    assert.equal(statSync(path.join(folder, ".env")).uid, 1234);
    assert.equal(permissions(folder), "600");
  });
});

describe("the secret of an install after npm run setup", () => {
  const NOTATIONS = {
    "single quotes": `APP_SECRET='${SECRET}'`,
    "no quotes": `APP_SECRET=${SECRET}`,
    "export, spaces and a comment": `  export APP_SECRET = "${SECRET}"  # production`,
    "a colon": `APP_SECRET: ${SECRET}`,
    "escaped quotes": `APP_SECRET="keep \\"this\\" secret 0123456789"`,
    "a dollar sign": `APP_SECRET='keep$this$secret-0123456789'`,
    "a value on two lines": `APP_SECRET="keep this\nsecret 0123456789"`,
    "fewer characters than the app needs": "APP_SECRET=short",
    "an empty line before the value": `APP_SECRET=\nAPP_SECRET=${SECRET}`,
  };
  for (const [name, line] of Object.entries(NOTATIONS)) {
    it(`stays when it is written with ${name}`, async () => {
      const folder = install({ ".env": `${line}\nBILLING=off\n` });
      await finished(folder);
      assert.equal(read(folder), `${line}\nBILLING=off\nDATABASE_URL="file:./dados/app.db"\nAPP_URL="http://localhost:3000"\n`);
    });
  }

  it("stays in dados/.segredo when the app already keeps it there", async () => {
    const envFiles: Array<Record<string, string>> = [{}, { ".env": 'APP_SECRET=""\nBILLING=off\n' }, { ".env": "app_secret=\n" }];
    for (const files of envFiles) {
      const folder = install({ ...files, "dados/.segredo": SECRET });
      const output = await finished(folder);
      assert.match(output, /dados\/\.segredo/);
      assert.ok(!output.includes(SECRET));
      assert.doesNotMatch(read(folder), /APP_SECRET="?[\w-]/);
      assert.equal(read(folder, "dados/.segredo"), SECRET);
    }
  });

  it("stays in another file or in the environment when the app reads it from there", async () => {
    const other = install({ ".env": "APP_SECRET=\n", ".env.production.local": `export APP_SECRET='${SECRET}'\n` });
    assert.match(await finished(other), /\.env\.production\.local/);
    assert.match(read(other), /^APP_SECRET=\n/);

    const environment = install({ ".env": "APP_SECRET=\n" });
    assert.ok(!(await finished(environment, {}, { APP_SECRET: SECRET })).includes(SECRET));
    assert.match(read(environment), /^APP_SECRET=\n/);
  });

  it("is not made when the person says that the app already runs somewhere else", async () => {
    const folder = install({ ".env": 'APP_SECRET="" # secret\nBILLING=off\n' });
    const output = await finished(folder, { "already run": "yes" });
    assert.match(output, /docker compose exec sistema cat dados\/\.segredo/);
    assert.match(read(folder), /^APP_SECRET="" # secret\nBILLING=off\n/);
  });

  it("is made in its own line when there is none yet", async () => {
    const folder = install({ ".env": "BILLING=off\nAPP_SECRET= # secret\nCRON_SECRET=cron\n" });
    await finished(folder, { "already run": "n" });
    assert.match(read(folder), /^BILLING=off\nAPP_SECRET="[\w-]{32}" # secret\nCRON_SECRET=cron\nDATABASE_URL=/);
  });

  const UNREAD = {
    "a name in lower case": `app_secret=${SECRET}`,
    "no equals sign": `APP_SECRET ${SECRET}`,
    "a command before the name": `set APP_SECRET=${SECRET}`,
    "quotes around the name": `"APP_SECRET"="${SECRET}"`,
    "an empty line after it": `APP_SECRET=${SECRET}\nAPP_SECRET=`,
    "a quote that is open in the line above": `NOTE="open\nAPP_SECRET=${SECRET}\nOTHER=x"`,
  };
  for (const [name, lines] of Object.entries(UNREAD)) {
    it(`stops the setup when the app cannot read it because of ${name}`, async () => {
      const folder = install({ ".env": `BILLING=off\n${lines}\n` });
      const output = await refused(folder);
      assert.match(output, name.includes("above") ? /[Ll]ine 3 of \.env/ : /[Ll]ine 2 of \.env/);
      assert.match(output, /APP_SECRET/);
    });
  }
});

describe("npm run setup when it cannot be sure of the result", () => {
  it("stops when .env is not a text file that the app reads", async () => {
    const utf16 = Buffer.from(`\uFEFFAPP_SECRET=${SECRET}\r\n`, "utf16le");
    for (const content of [utf16, utf16.subarray(2), Buffer.from([0x23, 0xe7, 0x0a])]) await refused(install({ ".env": content }));

    const folder = install();
    symlinkSync(path.join("not-mounted", "env"), path.join(folder, ".env"));
    const { code, output } = await setup(folder);
    assert.equal(code, 1);
    assert.match(output, /Nothing was written/);
    assert.ok(lstatSync(path.join(folder, ".env")).isSymbolicLink());
  });

  it("stops when the app and its scripts would read the new value in different ways", async () => {
    const dollar = await refused(install(), { Choose: "2", DATABASE_URL: "postgresql://user:pa$$word@db.example.com/app" });
    assert.match(dollar, /%24/);
    await refused(install({ ".env": `APP_SECRET=${SECRET}\nCOMPANY="Bob\n` }));
  });

  it("stops when the address is not of Postgres", async () => {
    assert.match(await refused(install({ ".env": IN_USE }), { Choose: "2", DATABASE_URL: "https://db.example.com" }), /Postgres/);
  });

  it("stops when .env changed while the questions were open", async () => {
    const folder = install({ ".env": `APP_SECRET=${SECRET}\n` });
    const edited = `APP_SECRET=${SECRET}\nBILLING=off\n`;
    const { code, output } = await setup(folder, { "Public address": () => writeFileSync(path.join(folder, ".env"), edited) });
    assert.equal(code, 1, output);
    assert.match(output, /Nothing was written/);
    assert.equal(read(folder), edited);
  });
});
