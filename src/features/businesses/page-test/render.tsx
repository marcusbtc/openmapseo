import { Writable } from "node:stream";
import { NextIntlClientProvider } from "next-intl";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import type { ReactNode } from "react";
import { renderToPipeableStream } from "react-dom/server";

import type { TeamRole } from "@/platform/auth/roles";
import type { MenuBusiness } from "@/ui/app/business-context";
import { RoleProvider } from "@/ui/app/opens";
import { BusinessProvider } from "@/features/businesses/current-business";

import { messages } from "./intl-stub";

type Search = Record<string, string | string[] | undefined>;
export type PageModule = { default: (props: { params: Promise<Record<string, string>>; searchParams: Promise<Search> }) => ReactNode | Promise<ReactNode> };

const router = { prefetch: () => undefined } as unknown as AppRouterInstance;

function toHtml(tree: ReactNode): Promise<string> {
  return new Promise((resolve, reject) => {
    let html = "";
    const target = new Writable({
      write(chunk, _, done) {
        html += String(chunk);
        done();
      },
      final(done) {
        resolve(html);
        done();
      },
    });
    const stream = renderToPipeableStream(tree, { onAllReady: () => stream.pipe(target), onShellError: reject, onError: reject });
  });
}

export async function openPage(page: PageModule, address: string, businesses: MenuBusiness[], params: Record<string, string> = {}, role: TeamRole = "dono"): Promise<string> {
  const url = new URL(address, "https://example.com");
  const content = await page.default({ params: Promise.resolve(params), searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) });
  return toHtml(
    <AppRouterContext value={router}>
      <PathnameContext value={url.pathname}>
        <SearchParamsContext value={url.searchParams}>
          <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
            <BusinessProvider businesses={businesses} saved={null}>
              <RoleProvider role={role}>{content}</RoleProvider>
            </BusinessProvider>
          </NextIntlClientProvider>
        </SearchParamsContext>
      </PathnameContext>
    </AppRouterContext>,
  );
}

export async function openedOrSent(page: PageModule, address: string, businesses: MenuBusiness[], params?: Record<string, string>): Promise<string> {
  try {
    return await openPage(page, address, businesses, params);
  } catch (error) {
    const sentTo = (error as { digest?: string }).digest?.split(";")[2];
    if (!sentTo) throw error;
    return `sent to ${sentTo}`;
  }
}
