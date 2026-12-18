import { SIGNATURE_HEADER } from "@/features/webhooks/signature";

export const SIGNATURE_TOLERANCE_SECONDS = 300;

export const DELIVERY_HEADER = "X-OpenMapSEO-Delivery";
export const EVENT_HEADER = "X-OpenMapSEO-Event";

export function zapierVerifyCode(): string {
  return [
    `const crypto = require("crypto");`,
    `const parts = Object.fromEntries((inputData.signature || "").split(",").map((part) => part.split("=")));`,
    `const timestamp = Number(parts.t);`,
    `const expected = crypto.createHmac("sha256", inputData.secret).update(timestamp + "." + inputData.body).digest("hex");`,
    `const fresh = Math.abs(Date.now() / 1000 - timestamp) <= ${SIGNATURE_TOLERANCE_SECONDS};`,
    `const given = Buffer.from(parts.v1 || "", "utf8");`,
    `const valid = fresh && given.length === expected.length && crypto.timingSafeEqual(given, Buffer.from(expected, "utf8"));`,
    `output = { valid, ...(valid ? JSON.parse(inputData.body) : {}) };`,
  ].join("\n");
}

export function nodeVerifyCode(): string {
  return [
    `import { createHmac, timingSafeEqual } from "node:crypto";`,
    ``,
    `export function verify(secret, header, rawBody, now = Date.now() / 1000) {`,
    `  const parts = Object.fromEntries(header.split(",").map((part) => part.split("=")));`,
    `  const timestamp = Number(parts.t);`,
    `  if (!Number.isInteger(timestamp) || Math.abs(now - timestamp) > ${SIGNATURE_TOLERANCE_SECONDS}) return false;`,
    `  const expected = createHmac("sha256", secret).update(\`\${timestamp}.\${rawBody}\`).digest();`,
    `  const given = Buffer.from(parts.v1 ?? "", "hex");`,
    `  return given.length === expected.length && timingSafeEqual(given, expected);`,
    `}`,
  ].join("\n");
}

export function makeFormulas(): string {
  return [
    `signature  first(map(<Headers>; value; name; ${SIGNATURE_HEADER}))`,
    `timestamp  replace(first(split(<signature>; ,)); t=; emptystring)`,
    `given      replace(last(split(<signature>; ,)); v1=; emptystring)`,
    `expected   sha256(<timestamp>.<value>; hex; <signing secret>)`,
  ].join("\n");
}

export function n8nSignatureExpression(): string {
  const header = SIGNATURE_HEADER.toLowerCase();
  return `{{ $json.headers["${header}"].split(",")[0].split("=")[1] + "." + JSON.stringify($json.body) }}`;
}
