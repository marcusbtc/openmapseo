"use client";

import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent } from "react";

import { keepInvite } from "./actions";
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

type Send = (email: string) => Promise<SendOutcome>;

export type InvitedEmail = { email: string; token: string; submit: string };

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

function AddressStep({ text, send, initial, onSent }: { text: EmailFormText["address"]; send: Send; initial: string; onSent: (email: string) => void }) {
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
    const outcome = await send(email);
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

function InvitedStep({ text, invited, send, onSent }: { text: EmailFormText["address"]; invited: InvitedEmail; send: Send; onSent: (email: string) => void }) {
  const [problem, setProblem] = useState<AddressProblem | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    const outcome = await send(invited.email);
    setPending(false);
    if (outcome === "sent") onSent(invited.email);
    else setProblem(outcome);
  }

  return (
    <form onSubmit={submit} className="oml-page ac-email" aria-busy={pending} noValidate>
      <Problem text={problem ? text.problems[problem] : null} />
      <button type="submit" className="oml-btn ac-email-submit" disabled={pending} aria-describedby={problem ? PROBLEM_ID : undefined}>
        {pending ? text.sending : invited.submit}
      </button>
    </form>
  );
}

function CodeStep({ text, send, sent, onSent, onChangeAddress }: { text: EmailFormText["code"]; send: Send; sent: SentCode; onSent: (email: string) => void; onChangeAddress: (() => void) | null }) {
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
    const outcome = await send(sent.email);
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
        {onChangeAddress ? (
          <button type="button" className="oml-btn3" onClick={onChangeAddress} disabled={pending !== null}>
            {text.again}
          </button>
        ) : null}
      </div>
    </form>
  );
}

async function sendInvitedCode(invited: InvitedEmail, locale: string): Promise<SendOutcome> {
  const kept = await keepInvite(invited.token).catch(() => null);
  if (kept) return requestCode(invited.email, locale);
  if (kept === false) window.location.reload();
  return "failed";
}

export function EmailSignIn({ text, locale, invited }: { text: EmailFormText; locale: string; invited?: InvitedEmail }) {
  const [sent, setSent] = useState<SentCode | null>(null);
  const [address, setAddress] = useState("");

  const send: Send = (email) => (invited ? sendInvitedCode(invited, locale) : requestCode(email, locale));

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
        <CodeStep text={text.code} send={send} sent={sent} onSent={codeSent} onChangeAddress={invited ? null : () => setSent(null)} />
      ) : invited ? (
        <InvitedStep text={text.address} invited={invited} send={send} onSent={codeSent} />
      ) : (
        <AddressStep text={text.address} send={send} initial={address} onSent={codeSent} />
      )}
    </div>
  );
}
