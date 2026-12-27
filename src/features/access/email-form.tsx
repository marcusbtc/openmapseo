"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";

import { checkCode, explainWrongCode, requestCode, type CheckOutcome, type SendOutcome } from "./email-code-client";
import { EMAIL_CODE_LENGTH, readCode, readEmail } from "@/platform/auth/email-sign-in";
import { SIGNED_IN_PATH } from "./intent";

type AddressProblem = Exclude<SendOutcome, "sent">;
type CodeProblem = Exclude<CheckOutcome, "signedIn"> | "incomplete" | "notSent";

export type EmailFormText = {
  address: { label: string; placeholder: string; submit: string; sending: string; problems: Record<AddressProblem, string> };
  code: { label: string; submit: string; checking: string; resend: string; sending: string; again: string; problems: Record<CodeProblem, string> };
  sent: string;
  newest: string;
};

type SentCode = { email: string; at: number; count: number };

const SENT_ID = "ac-email-sent";
const PROBLEM_ID = "ac-email-problem";

function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p id={PROBLEM_ID} role="alert" className="ac-problem">
      {text}
    </p>
  );
}

function AddressStep({ text, locale, initial, onSent }: { text: EmailFormText["address"]; locale: string; initial: string; onSent: (email: string) => void }) {
  const [problem, setProblem] = useState<AddressProblem | null>(null);
  const [pending, setPending] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const email = readEmail(input.current?.value);
    if (!email) {
      setProblem("invalid");
      input.current?.focus();
      return;
    }
    setPending(true);
    const outcome = await requestCode(email, locale);
    setPending(false);
    if (outcome === "sent") onSent(email);
    else setProblem(outcome);
  }

  return (
    <form onSubmit={submit} className="oml-page ac-email" aria-busy={pending} noValidate>
      <label className="oml-lb">
        {text.label}
        <input
          ref={input}
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          spellCheck={false}
          required
          defaultValue={initial}
          autoFocus={initial !== ""}
          className="oml-in"
          placeholder={text.placeholder}
          aria-invalid={problem === "invalid" ? true : undefined}
          aria-describedby={problem ? PROBLEM_ID : undefined}
        />
      </label>
      <Problem text={problem ? text.problems[problem] : null} />
      <button type="submit" className="oml-btn ac-email-submit" disabled={pending}>
        {pending ? text.sending : text.submit}
      </button>
    </form>
  );
}

function CodeStep({ text, locale, sent, onSent, onChangeAddress }: { text: EmailFormText["code"]; locale: string; sent: SentCode; onSent: (email: string) => void; onChangeAddress: () => void }) {
  const [digits, setDigits] = useState("");
  const [problem, setProblem] = useState<CodeProblem | null>(null);
  const [pending, setPending] = useState<"check" | "resend" | null>(null);
  const wrongTries = useRef(0);
  const input = useRef<HTMLInputElement>(null);
  const resendButton = useRef<HTMLButtonElement>(null);
  const spent = problem === "expired" || problem === "exhausted";

  useEffect(() => {
    if (pending) return;
    if (spent) return resendButton.current?.focus();
    input.current?.focus();
    input.current?.select();
  }, [pending, spent, problem, sent]);

  function pasteCode(event: ClipboardEvent<HTMLInputElement>) {
    const pasted = readCode(event.clipboardData.getData("text"));
    if (pasted.length !== EMAIL_CODE_LENGTH) return;
    event.preventDefault();
    setDigits(pasted);
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || spent) return;
    if (digits.length !== EMAIL_CODE_LENGTH) {
      setProblem("incomplete");
      input.current?.focus();
      return;
    }
    setPending("check");
    const outcome = await checkCode(sent.email, digits);
    if (outcome === "signedIn") {
      window.location.assign(SIGNED_IN_PATH);
      return;
    }
    if (outcome === "wrong") wrongTries.current += 1;
    setProblem(outcome === "wrong" ? explainWrongCode({ wrongTries: wrongTries.current, ageMs: Date.now() - sent.at }) : outcome);
    setPending(null);
  }

  async function resend() {
    if (pending) return;
    setPending("resend");
    const outcome = await requestCode(sent.email, locale);
    setPending(null);
    if (outcome !== "sent") {
      setProblem(outcome === "busy" ? "busy" : "notSent");
      return;
    }
    wrongTries.current = 0;
    setDigits("");
    setProblem(null);
    onSent(sent.email);
  }

  return (
    <form onSubmit={check} className="oml-page ac-email" aria-busy={pending !== null} noValidate>
      <label className="oml-lb">
        {text.label}
        <input
          ref={input}
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          spellCheck={false}
          required
          value={digits}
          onChange={(event) => setDigits(readCode(event.target.value))}
          onPaste={pasteCode}
          readOnly={pending !== null}
          className="oml-in ac-code"
          aria-invalid={problem === "wrong" || problem === "incomplete" ? true : undefined}
          aria-describedby={problem ? `${PROBLEM_ID} ${SENT_ID}` : SENT_ID}
        />
      </label>
      <Problem text={problem ? text.problems[problem] : null} />
      {spent ? null : (
        <button type="submit" className="oml-btn ac-email-submit" disabled={pending !== null}>
          {pending === "check" ? text.checking : text.submit}
        </button>
      )}
      <div className="ac-code-exits">
        <button ref={resendButton} type="button" className={spent ? "oml-btn ac-email-submit" : "oml-btn3"} onClick={resend} disabled={pending !== null}>
          {pending === "resend" ? text.sending : text.resend}
        </button>
        <button type="button" className="oml-btn3" onClick={onChangeAddress} disabled={pending !== null}>
          {text.again}
        </button>
      </div>
    </form>
  );
}

export function EmailSignIn({ text, locale }: { text: EmailFormText; locale: string }) {
  const [sent, setSent] = useState<SentCode | null>(null);
  const [address, setAddress] = useState("");

  function codeSent(email: string) {
    setAddress(email);
    setSent((previous) => ({ email, at: Date.now(), count: (previous?.count ?? 0) + 1 }));
  }

  return (
    <div className="oml-page ac-email-box">
      <p id={SENT_ID} role="status" className="ac-sent">
        {sent ? <span key={sent.count}>{[text.sent.replace("{email}", sent.email), ...(sent.count > 1 ? [text.newest] : [])].join(" ")}</span> : null}
      </p>
      {sent ? (
        <CodeStep text={text.code} locale={locale} sent={sent} onSent={codeSent} onChangeAddress={() => setSent(null)} />
      ) : (
        <AddressStep text={text.address} locale={locale} initial={address} onSent={codeSent} />
      )}
    </div>
  );
}
