"use client";

import { unstable_rethrow } from "next/navigation";
import { useActionState, useCallback, useEffect, useRef, useTransition, type FormEvent } from "react";

import { answerLost, startOpening } from "./signals";

type Work = () => void | Promise<void>;

export async function answered<T>(work: () => Promise<T>, lost: () => T): Promise<T> {
  try {
    return await work();
  } catch (error) {
    unstable_rethrow(error);
    answerLost(error);
    return lost();
  }
}

export function useWork(): [boolean, (work: Work, lost?: () => void) => void] {
  const [pending, start] = useTransition();
  const begin = useCallback((work: Work, lost?: () => void) => start(() => answered(async () => work(), () => lost?.())), [start]);
  return [pending, begin];
}

export function useOpening(pending: boolean): void {
  useEffect(() => (pending ? startOpening() : undefined), [pending]);
}

function refused(answer: unknown): boolean {
  return typeof answer === "object" && answer !== null && "ok" in answer && answer.ok === false;
}

export function useAnswer<State, Input>(action: (previous: Awaited<State>, input: Input) => State | Promise<State>, initial: Awaited<State>) {
  const keep = useRef(false);
  const [state, send, pending] = useActionState<State, Input>(async (previous, input) => {
    keep.current = false;
    const next = await answered<Awaited<State>>(
      async (): Promise<Awaited<State>> => await action(previous, input),
      () => {
        keep.current = true;
        return previous;
      },
    );
    if (refused(next)) keep.current = true;
    return next;
  }, initial);
  const keepTyped = (event: FormEvent<HTMLFormElement>) => {
    if (keep.current) event.preventDefault();
  };
  return [state, send, pending, keepTyped] as const;
}
