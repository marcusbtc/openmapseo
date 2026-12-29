const OPENS = /^(break|opt|alt)\b/;

function readBlock(lines, at) {
  const steps = [];
  let index = at;
  while (index < lines.length) {
    const line = lines[index];
    if (line === "end" || line.startsWith("else")) return { steps, next: index };
    const opened = OPENS.exec(line);
    if (!opened) {
      steps.push(line);
      index += 1;
      continue;
    }
    const branches = [];
    let stop = index;
    do {
      const branch = readBlock(lines, stop + 1);
      branches.push(branch.steps);
      stop = branch.next;
    } while (lines[stop]?.startsWith("else"));
    steps.push({ kind: opened[1], branches });
    index = stop + 1;
  }
  return { steps, next: index };
}

function follow(steps) {
  let open = [[]];
  const ended = [];
  for (const step of steps) {
    if (typeof step === "string") {
      open = open.map((way) => [...way, step]);
      continue;
    }
    const inside = step.branches.map(follow);
    const through = open.flatMap((way) => inside.flatMap((branch) => branch.open.map((rest) => [...way, ...rest])));
    ended.push(...open.flatMap((way) => inside.flatMap((branch) => branch.ended.map((rest) => [...way, ...rest]))));
    if (step.kind === "break") ended.push(...through);
    else open = step.kind === "opt" ? [...open, ...through] : through;
  }
  return { open, ended };
}

const namedIn = (message) => /\(([^()]+)\)$/.exec(message)?.[1].split(", ") ?? [];

export function sequencePaths(drawing, targets) {
  const lines = drawing.split("\n").map((line) => line.trim());
  const { open, ended } = follow(readBlock(lines, 0).steps);
  const toTargets = new RegExp(`^\\w+->>(?:${targets.join("|")}): `);
  return [...open, ...ended].map((way) => way.filter((line) => toTargets.test(line)).map(namedIn));
}
