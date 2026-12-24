// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const dal = vi.hoisted(() => ({
  searchQuotesDal: vi.fn(),
}));

vi.mock("@/dal/quotes", () => ({
  searchQuotesDal: dal.searchQuotesDal,
}));

import { GET } from "@/app/api/quotes/search/route";

const request = (path: string) =>
  new NextRequest(`https://example.test${path}`);

describe("GET /api/quotes/search", () => {
  const path = "/api/quotes/search";

  beforeEach(() => dal.searchQuotesDal.mockReset());

  it("returns nothing without querying when there is no query", async () => {
    const res = await GET(request(path));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [] });
    expect(dal.searchQuotesDal).not.toHaveBeenCalled();
  });

  it("returns nothing for an empty query", async () => {
    const res = await GET(request(`${path}?query=`));
    expect(await res.json()).toEqual({ data: [] });
    expect(dal.searchQuotesDal).not.toHaveBeenCalled();
  });

  it("returns the matches for the query", async () => {
    dal.searchQuotesDal.mockResolvedValue({ data: [{ id: "q-1" }] });
    const res = await GET(request(`${path}?query=acme%20co`));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [{ id: "q-1" }] });
    expect(dal.searchQuotesDal).toHaveBeenCalledWith("acme co");
  });

  it("returns a 500 with the error when the search fails", async () => {
    dal.searchQuotesDal.mockResolvedValue({ error: "No org" });
    const res = await GET(request(`${path}?query=x`));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "No org" });
  });
});
