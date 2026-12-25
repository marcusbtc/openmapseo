const RESEND = "https://api.resend.com/emails";
const SIGN_IN_CODE = /\b\d{6}\b/;

export function install(record) {
  const next = globalThis.fetch;
  globalThis.fetch = async (input, init = {}) => {
    if (String(input instanceof Request ? input.url : input) !== RESEND) return next(input, init);
    const message = JSON.parse(init.body);
    record("POST", RESEND, init.body);
    console.log(`\nSign-in code for ${message.to}: ${SIGN_IN_CODE.exec(message.text)?.[0] ?? "none"}\n`);
    return Response.json({ id: "demo" });
  };
}
