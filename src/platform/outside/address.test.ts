import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { checkAddress, checkOutsideUrl, isBlockedIp } from "./address";

const each = (ips: string[], blocked: boolean) => ips.forEach((ip) => assert.equal(isBlockedIp(ip), blocked, ip));

describe("addresses outside the server", () => {
  it("blocks private, loopback, link-local, carrier-grade, multicast and unspecified addresses", () => {
    each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "172.20.0.1", "172.31.255.255", "192.168.0.10", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1", "192.88.99.1"], true);
    each(["::1", "::", "fe80::1", "fec0::1", "fc00::1", "fd00::1", "fd12:3456::1", "ff02::1"], true);
    each(["garbage", "", "127.1", "1.2.3.4.5"], true);
  });

  it("blocks an IPv6 address that carries a private IPv4 one", () => {
    each(["::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:10.0.0.1", "::127.0.0.1", "::7f00:1"], true);
    each(["64:ff9b::a00:1", "64:ff9b::7f00:1", "64:ff9b::169.254.169.254", "64:ff9b:1::7f00:1"], true);
    each(["2002:7f00:1::", "2002:a00:1::1", "2002:c0a8:101:1::1"], true);
  });

  it("blocks the IPv6 ranges that no public site uses", () => {
    each(["100::1", "2001::1", "2001:2::1", "2001:db8::1", "3fff::1", "4000::1", "5f00::1"], true);
  });

  it("lets public addresses through, in either family", () => {
    each(["8.8.8.8", "1.1.1.1", "142.250.79.36", "172.15.255.255", "172.32.0.1", "192.88.98.1"], false);
    each(["2606:4700:4700::1111", "2800:3f0:4001:80c::2004", "::ffff:8.8.8.8", "64:ff9b::808:808", "2002:808:808::1"], false);
  });

  it("refuses a host when any address it resolves to is private, after the DNS lookup", async () => {
    const lookup = (answers: string[]) => async () => answers.map((address) => ({ address, family: address.includes(":") ? 6 : 4 }));
    assert.deepEqual(await checkAddress("hooks.example.com", lookup(["93.184.216.34"])), { ok: true, address: "93.184.216.34", family: 4 });
    assert.deepEqual(await checkAddress("rebind.example.com", lookup(["93.184.216.34", "10.0.0.5"])), { ok: false, code: "private" });
    assert.deepEqual(await checkAddress("nat64.example.com", lookup(["64:ff9b::7f00:1"])), { ok: false, code: "private" });
    assert.deepEqual(await checkAddress("nowhere.example.com", async () => []), { ok: false, code: "dns" });
    assert.deepEqual(
      await checkAddress("fail.example.com", async () => {
        throw new Error("ENOTFOUND");
      }),
      { ok: false, code: "dns" },
    );
  });

  it("checks a host that is already a number without asking the DNS", async () => {
    const asked = async () => {
      throw new Error("should not ask");
    };
    assert.deepEqual(await checkAddress("8.8.8.8", asked), { ok: true, address: "8.8.8.8", family: 4 });
    assert.deepEqual(await checkAddress("[2606:4700:4700::1111]", asked), { ok: true, address: "2606:4700:4700::1111", family: 6 });
    assert.deepEqual(await checkAddress("[64:ff9b::7f00:1]", asked), { ok: false, code: "private" });
  });
});

describe("links outside the server", () => {
  const code = (raw: string, options?: { anyPort: boolean }) => {
    const checked = checkOutsideUrl(raw, options);
    return checked.ok ? "ok" : checked.code;
  };

  it("opens public http and https on the default ports, without a password", () => {
    assert.deepEqual(checkOutsideUrl(" https://site.example/a?b=1 "), { ok: true, url: new URL("https://site.example/a?b=1") });
    for (const raw of ["http://site.example/", "https://site.example:443/", "http://site.example:80/", "https://8.8.8.8/", "https://[2606:4700:4700::1111]/"]) assert.equal(code(raw), "ok", raw);
    for (const raw of ["", "not a url", "ftp://site.example/", "file:///etc/passwd", "javascript:alert(1)", "https://user:pw@site.example/", "https://site.example:8080/"]) assert.equal(code(raw), "url", raw);
    assert.equal(code("https://site.example:8080/", { anyPort: true }), "ok");
    assert.equal(code(`https://site.example/?q=${"a".repeat(2_000)}`), "url");
  });

  it("refuses private hosts, by name or by number, however the number is written", () => {
    for (const host of ["localhost", "localhost.", "app.localhost", "printer.local", "db.internal", "DB.Internal.", "intranet"]) assert.equal(code(`https://${host}/`), "private", host);
    for (const host of ["127.0.0.1", "127.1", "2130706433", "0x7f.0.0.1", "0177.0.0.1", "169.254.169.254", "192.88.99.1", "[::1]", "[::ffff:7f00:1]", "[64:ff9b::7f00:1]", "[2002:7f00:1::]"]) assert.equal(code(`http://${host}/`), "private", host);
  });
});
