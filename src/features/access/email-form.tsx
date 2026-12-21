"use client";

import { useState, type FormEvent } from "react";

import { EMAIL_LINK_BUSY, EMAIL_LINK_ENDPOINT, readEmail } from "./email-sign-in";
import { SIGNED_IN_PATH } from "./intent";

export type EmailFormText = {
  label: string;
  placeholder: string;
  submit: string;
  sending: string;
  sent: string;
  invalid: string;
  busy: string;
  failed: string;
  again: string;
};

type Outcome = "sent" | "invalid" | "busy" | "failed";

async function askForLink(email: string, locale: string, errorPage: string): Promise<Outcome> {
  try {
    const response = await fetch(EMAIL_LINK_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, callbackURL: SIGNED_IN_PATH, newUserCallbackURL: SIGNED_IN_PATH, errorCallbackURL: errorPage, metadata: { locale } }),
    });
    if (response.ok) return "sent";
    const body = (await response.json().catch(() => null)) as { code?: unknown } | null;
    return response.status === 429 || body?.code === EMAIL_LINK_BUSY ? "busy" : "failed";
  } catch {
    return "failed";
  }
}

export function EmailSignIn({ text, locale, errorPage }: { text: EmailFormText; locale: string; errorPage: string }) {
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [sentTo, setSentTo] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const email = readEmail(new FormData(event.currentTarget).get("email"));
    if (!email) {
      setOutcome("invalid");
      return;
    }
    setPending(true);
    const result = await askForLink(email, locale, errorPage);
    setPending(false);
    setSentTo(email);
    setOutcome(result);
  }

  const problem = outcome && outcome !== "sent" ? text[outcome] : null;
  return (
    <div className="oml-page ac-email-box">
      <p role="status" className="ac-sent">
        {outcome === "sent" ? text.sent.replace("{email}", sentTo) : null}
      </p>
      {outcome === "sent" ? (
        <button type="button" className="oml-btn3 ac-again" onClick={() => setOutcome(null)}>
          {text.again}
        </button>
      ) : (
        <form onSubmit={submit} className="oml-page ac-email" aria-busy={pending} noValidate>
          <label className="oml-lb">
            {text.label}
            <input
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              spellCheck={false}
              required
              defaultValue={sentTo}
              autoFocus={sentTo !== ""}
              className="oml-in"
              placeholder={text.placeholder}
              aria-invalid={outcome === "invalid" ? true : undefined}
              aria-describedby={problem ? "ac-email-problem" : undefined}
            />
          </label>
          {problem ? (
            <p id="ac-email-problem" role="alert" className="ac-problem">
              {problem}
            </p>
          ) : null}
          <button type="submit" className="oml-btn ac-email-submit" disabled={pending}>
            {pending ? text.sending : text.submit}
          </button>
        </form>
      )}
    </div>
  );
}
