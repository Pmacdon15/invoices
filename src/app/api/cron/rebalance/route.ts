import { NextResponse } from "next/server";
import { getAllOrgIds, rebalanceOrgItems } from "@/db/utils";
import { secretMatches } from "@/lib/secrets";

export async function GET(req: Request) {
  // Vercel Cron sends `Authorization: Bearer $CRON_SECRET`. With no secret
  // configured, nothing is accepted.
  const secret = process.env.CRON_SECRET;
  const expected = secret ? `Bearer ${secret}` : undefined;
  if (!secretMatches(req.headers.get("authorization"), expected)) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    // Get all unique org_ids
    const orgs = await getAllOrgIds();

    console.log(`Starting rebalance for ${orgs.length} organizations`);

    for (const org of orgs) {
      await rebalanceOrgItems(org.org_id);
    }

    return NextResponse.json({ success: true, processed: orgs.length });
  } catch (error) {
    // The details stay in the server log, out of the response.
    console.error("Cron Rebalance Error:", error);
    return NextResponse.json(
      { success: false, error: "Rebalance failed" },
      { status: 500 },
    );
  }
}
