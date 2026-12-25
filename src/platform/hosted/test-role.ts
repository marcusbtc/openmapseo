import { registerHooks } from "node:module";

const ROLE = new URL("./role.ts", import.meta.url).href;

registerHooks({
  load: (url, context, nextLoad) => (url.split("?")[0] === ROLE ? { format: "module", source: "export const SERVES_INSTALLS = false;", shortCircuit: true } : nextLoad(url, context)),
});
