import http from "node:http";
import https from "node:https";
import { isIP, type AddressInfo } from "node:net";
import type { TestContext } from "node:test";

import type { Lookup } from "./address";

export const PUBLIC_IP = "93.184.216.34";

export type FakeInternet = { lookup: Lookup; dialled: string[]; visited: string[] };

function plain(url: URL): URL {
  const local = new URL(url);
  local.protocol = "http:";
  return local;
}

export async function fakeInternet(test: TestContext, names: Record<string, string[]>, listener: http.RequestListener): Promise<FakeInternet> {
  const dialled: string[] = [];
  const visited: string[] = [];
  const server = http.createServer((request, response) => {
    visited.push(`${request.headers.host?.replace(/:\d+$/, "")}${request.url}`);
    listener(request, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  test.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  const realRequest = http.request;
  const requestToServer = (url: URL, options: http.RequestOptions, onResponse: (response: http.IncomingMessage) => void) =>
    realRequest(
      plain(url),
      {
        ...options,
        port,
        lookup: (host, asked, connect) =>
          options.lookup!(host, asked, (error, addresses) => {
            if (error) return connect(error, "");
            dialled.push(...(Array.isArray(addresses) ? addresses.map(({ address }) => address) : [addresses]));
            return asked.all ? connect(null, [{ address: "127.0.0.1", family: 4 }]) : connect(null, "127.0.0.1", 4);
          }),
      },
      onResponse,
    );
  test.mock.method(http, "request", requestToServer);
  test.mock.method(https, "request", requestToServer);
  const lookup: Lookup = async (host) => (names[host] ?? []).map((address) => ({ address, family: isIP(address) }));
  return { lookup, dialled, visited };
}
