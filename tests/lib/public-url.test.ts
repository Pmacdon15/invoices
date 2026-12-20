import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ lookup: vi.fn() }));
vi.mock("node:dns/promises", () => ({
  default: { lookup: mocks.lookup },
  lookup: mocks.lookup,
}));

import { isNonPublicAddress, unsafeUrlReason } from "@/lib/public-url";

describe("isNonPublicAddress", () => {
  it.each([
    "93.184.216.34",
    "8.8.8.8",
    "100.128.0.1",
    "169.255.0.1",
    "172.32.0.1",
    "192.169.0.1",
    "198.20.0.1",
    "2606:4700::1111",
  ])("allows the public address %s", (address) => {
    expect(isNonPublicAddress(address)).toBe(false);
  });

  it.each([
    "0.0.0.0",
    "10.1.2.3",
    "127.0.0.1",
    "224.0.0.1",
    "255.255.255.255",
    "100.64.0.1",
    "169.254.169.254",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "198.18.0.1",
    "198.19.0.1",
    "::",
    "::1",
    "::ffff:7f00:1",
    "::ffff:127.0.0.1",
    "fc00::1",
    "fd12::1",
    "fe80::1",
    "FEBF::1",
    "ff02::1",
    "64:ff9b::a00:1",
    "2002:a00::1",
    "not-an-ip",
    "",
  ])("refuses %s", (address) => {
    expect(isNonPublicAddress(address)).toBe(true);
  });
});

describe("unsafeUrlReason", () => {
  beforeEach(() => {
    mocks.lookup.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  const reason = (url: string) => unsafeUrlReason(new URL(url));

  it("accepts a public https URL", async () => {
    await expect(reason("https://example.test/logo.png")).resolves.toBeNull();
    expect(mocks.lookup).toHaveBeenCalledWith("example.test", { all: true });
  });

  it("accepts a public IP address without a DNS lookup", async () => {
    await expect(reason("https://93.184.216.34/a.png")).resolves.toBeNull();
    expect(mocks.lookup).not.toHaveBeenCalled();
  });

  it.each([
    ["http://example.test/a.png", "must start with https://"],
    ["https://user:pw@example.test/a.png", "user name or password"],
    ["https://:pw@example.test/a.png", "user name or password"],
    ["https://example.test:8443/a.png", "standard https port"],
    ["https://127.0.0.1/a.png", "public internet address"],
    ["https://[::1]/a.png", "public internet address"],
    ["https://[::ffff:169.254.169.254]/", "public internet address"],
  ])("refuses %s", async (url, text) => {
    await expect(reason(url)).resolves.toContain(text);
  });

  it("refuses a host that resolves to any non-public address", async () => {
    mocks.lookup.mockResolvedValue([
      { address: "93.184.216.34", family: 4 },
      { address: "10.0.0.5", family: 4 },
    ]);
    await expect(reason("https://localhost/a.png")).resolves.toBe(
      "must point to a public internet address",
    );
  });

  it("refuses a host that resolves to nothing", async () => {
    mocks.lookup.mockResolvedValue([]);
    await expect(reason("https://example.test/a.png")).resolves.toBe(
      "must point to a public internet address",
    );
  });

  it("refuses a host that can't be found", async () => {
    mocks.lookup.mockRejectedValue(new Error("ENOTFOUND"));
    await expect(reason("https://nowhere.test/a.png")).resolves.toBe(
      "points to a host that couldn't be found",
    );
  });
});
