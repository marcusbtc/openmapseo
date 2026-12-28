import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { NextIntlClientProvider, type Messages } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { TeamRole } from "@/platform/auth/roles";

import { AskManager, OpenOnly, RoleProvider } from "./opens";

const source = new URL("../../", import.meta.url);
const messages = JSON.parse(readFileSync(new URL("../messages/en.json", source), "utf8")) as Messages;

const shownTo = (role: TeamRole, children: ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <RoleProvider role={role}>{children}</RoleProvider>
    </NextIntlClientProvider>,
  );

const CLOSED_LINK = /["'`](?:\/app\/(?:connections|team|brand|clients|alerts|credits)(?![\w-])|\/api\/app\/connect)/;
const CHECKED = /OpenOnly|useCanOpen|hasPermission|routeGuard|gerirConta|gerirEquipe|allowedRoute|mayConnect/;

const SHOWN_ONLY_TO_WHO_CAN: Record<string, string> = {
  "features/account/account-links.tsx": "the account screen passes only the links that the role opens",
  "features/alerts/destinations.tsx": "part of Alerts, which the route guard closes",
  "features/businesses/google-accounts-section.tsx": "part of Connections, which the route guard closes",
  "features/businesses/not-in-use.tsx": "shown with the Google list, which only who manages the account reads",
  "features/clients/clients-screen.tsx": "part of Clients, which the route guard closes",
  "features/connections/other-connections.tsx": "part of Connections, which the route guard closes",
  "features/connections/panel.tsx": "part of Connections, which the route guard closes",
  "features/credit-history/screen.tsx": "part of Credits, which the route guard closes",
  "features/offers/services/hero.tsx": "the services screen never picks the connect step for the others",
  "features/post-analysis/next-steps.tsx": "the analysis screen never picks the connect step for the others",
  "features/posts/posts-hero.tsx": "the calendar never picks the connect step for the others",
  "features/profile-brand/client-brands.tsx": "part of Brand, which the route guard closes",
  "features/profile/card.tsx": "the profile page passes manage only to who manages the account",
  "features/shell/business-switcher.tsx": "the top bar passes the link only to who manages the account",
  "features/team/access-map-view.tsx": "part of Team, which the route guard closes",
  "features/team/forms.tsx": "part of Team, which the route guard closes",
};

describe("a link to a screen that the role cannot open", () => {
  const link = (
    <OpenOnly to="/app/connections" instead={<AskManager className="oml-s" />}>
      <a href="/app/connections">Connect Google</a>
    </OpenOnly>
  );

  it("is a link for the owner and the manager", () => {
    for (const role of ["dono", "gerente"] as const) assert.match(shownTo(role, link), /href="\/app\/connections"/, role);
  });

  it("tells the analyst and the reader whom to ask instead", () => {
    for (const role of ["analista", "leitor"] as const) {
      const html = shownTo(role, link);
      assert.doesNotMatch(html, /href/, role);
      assert.match(html, /Only the owner or a manager can do this/, role);
    }
  });

  it("disappears when there is nothing to say instead", () => {
    assert.equal(shownTo("analista", <OpenOnly to="/api/app/connect/google-empresa">Connect</OpenOnly>), "");
    assert.equal(shownTo("analista", <OpenOnly to="/app/posts">Posts</OpenOnly>), "Posts");
  });

  it("is checked in every file that has one", () => {
    const files = globSync("{app,features,ui}/**/*.tsx", { cwd: source }).filter((file) => !/\.test\./.test(file));
    const linking = files.filter((file) => CLOSED_LINK.test(readFileSync(new URL(file, source), "utf8")));
    const unchecked = linking.filter((file) => !CHECKED.test(readFileSync(new URL(file, source), "utf8")));
    assert.ok(linking.length > unchecked.length);
    assert.deepEqual(unchecked.sort(), Object.keys(SHOWN_ONLY_TO_WHO_CAN).sort());
  });
});
