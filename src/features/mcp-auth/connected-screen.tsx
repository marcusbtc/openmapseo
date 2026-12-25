import Link from "next/link";

import { db } from "@/platform/db/db";

import { OAuthFrame, OAuthMessage } from "./frame";
import type { ConnectedState } from "./google-connect";
import { GOOGLE_BUSINESSES_PATH } from "@/platform/auth/agents/paths";
import { signedInPerson } from "./person";
import { oauthTexts } from "./texts";

const STATES: readonly ConnectedState[] = ["done", "expired", "account", "role", "disabled"];

async function googleConnected(): Promise<boolean> {
  const person = await signedInPerson();
  if (!person) return false;
  return (await db.connectedAccount.count({ where: { accountId: person.accountId, network: "GOOGLE_BUSINESS", validatedAt: { not: null } } })) > 0;
}

export async function ConnectedScreen({ state }: { state: string | undefined }) {
  const { t, frame } = await oauthTexts();
  const asked = STATES.find((candidate) => candidate === state) ?? "done";
  const shown = asked === "done" && !(await googleConnected()) ? "pending" : asked;
  return (
    <OAuthFrame texts={frame}>
      <OAuthMessage title={t(`connected.${shown}Title`)} lede={t(`connected.${shown}Lede`)}>
        {shown === "done" ? (
          <div className="ma-actions">
            <Link className="oml-btn2" href={GOOGLE_BUSINESSES_PATH}>
              {t("connected.choose")}
            </Link>
          </div>
        ) : null}
      </OAuthMessage>
    </OAuthFrame>
  );
}
