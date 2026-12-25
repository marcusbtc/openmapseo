import "server-only";

import { z } from "zod";

import { readBalance } from "@/features/gbp/balance";
import { discountInForce, quote, regularQuote } from "@/features/gbp/prices";
import { db } from "@/platform/db/db";

import { readMonth, readTimeZone } from "@/features/credit-history/model";
import { listCreditMovements } from "@/features/credit-history/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { keyOwner } from "@/features/account-api/owner";
import { AccountApiError } from "@/features/account-api/failures";
import { MOVEMENT_TYPE_LIST, movementItemName, movementTypeName, PRICE_NAME_LIST, priceList, priceUnitList } from "@/features/account-api/price-names";
import { isoDate, pageOffset } from "@/features/account-api/shared";
import { PURCHASE_ACTIONS } from "@/features/account-api/tools/purchase-tools";

const priceFields = () => z.object(Object.fromEntries(PRICE_NAME_LIST.map((name) => [name, z.number()])) as Record<(typeof PRICE_NAME_LIST)[number], z.ZodNumber>);
const pricesOutput = priceFields().describe("Credits that every priced item costs for the number of units in priceUnits, at the price in force.");
const priceUnitsOutput = priceFields().describe("Units that the price of each item pays for. It is 1 except for gridPoint, which is 3: a standard grid costs 1 credit for every 3 pins, rounded up once per grid.");
const regularPricesOutput = priceFields().describe("Credits per unit of every priced item without a discount. Equal to prices when no discount is running.");

const getCredits = defineAction({
  name: "get_credits",
  description: "The balance, the last 20 credit movements, and the full price list: what every priced item costs in credits and how many units that price pays for. While a discount is running, prices has the price in force, regularPrices the price without it, and discount says the percent and the last day. A discount applies to the total of a read and rounds up, so a read of several units can cost less than the units times the unit price. Costs written in the action descriptions are regular prices; this answer has the price in force.",
  scope: "read",
  method: "GET",
  path: "/credits",
  input: z.object({}),
  output: z.object({
    balance: z.number(),
    movements: z.array(
      z.object({
        type: z.enum(MOVEMENT_TYPE_LIST),
        credits: z.number().describe("Negative when credits left the balance."),
        item: z.string().describe("A key of prices, a monthly plan id, payg for pay as you go, the pack id of an older purchase, adjustment, stripe_refund, stripe_dispute or stripe_dispute_won for a refunded or disputed payment, or other."),
        balanceAfter: z.number(),
        at: isoDate,
      }),
    ),
    prices: pricesOutput,
    regularPrices: regularPricesOutput,
    discount: z
      .object({ percent: z.number().describe("Percent taken off the credits of every paid read."), until: z.string().describe("Last day of the discount as YYYY-MM-DD.") })
      .nullable()
      .describe("null when no discount is running."),
    priceUnits: priceUnitsOutput,
  }),
  async run({ accountId }) {
    const [balance, movements] = await Promise.all([
      readBalance(accountId),
      db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "desc" }, take: 20, select: { type: true, credits: true, item: true, balanceAfter: true, createdAt: true } }),
    ]);
    return {
      balance,
      movements: movements.map((m) => ({ type: movementTypeName(m.type), credits: m.credits, item: movementItemName(m.type, m.item), balanceAfter: m.balanceAfter, at: m.createdAt.toISOString() })),
      prices: priceList(quote),
      regularPrices: priceList(regularQuote),
      discount: discountInForce(),
      priceUnits: priceUnitList(),
    };
  },
});

const listCreditMovementsAction = defineAction({
  name: "list_credit_movements",
  description: "The credit history of the account, newest first: every credit that came in or left, with what it was for, the profile when the movement belongs to one, and the balance after it. Filter by type and by month; the month is read in time_zone. Free.",
  scope: "read",
  method: "GET",
  path: "/credit-movements",
  input: z.object({
    type: z.enum(MOVEMENT_TYPE_LIST).optional().describe("Only movements of this type."),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).optional().describe("Only movements of this month, as YYYY-MM."),
    time_zone: z.string().min(1).max(64).optional().describe("IANA time zone the month is read in, such as America/Sao_Paulo. Defaults to UTC."),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: pageOffset,
  }),
  output: z.object({
    total: z.number().describe("Movements that match the filters."),
    balance: z.number(),
    movements: z.array(
      z.object({
        id: z.string(),
        at: isoDate,
        type: z.enum(MOVEMENT_TYPE_LIST),
        item: z.string().describe("Same names as in get_credits."),
        profile: z.object({ id: z.string(), name: z.string() }).nullable().describe("The profile the movement belongs to, when its reference names one the key can see."),
        credits: z.number().describe("Negative when credits left the balance."),
        balanceAfter: z.number(),
      }),
    ),
  }),
  async run(context, args) {
    const timeZone = args.time_zone === undefined ? "UTC" : readTimeZone(args.time_zone);
    if (!timeZone) throw new AccountApiError(400, "invalid_params", "time_zone is not a known IANA time zone, such as America/Sao_Paulo.");
    const visible = (await keyOwner(context))?.profiles ?? null;
    const page = await listCreditMovements(context.accountId, {
      type: (args.type as (typeof MOVEMENT_TYPE_LIST)[number] | undefined) ?? null,
      month: readMonth(args.month),
      timeZone,
      offset: Number(args.offset ?? 0),
      limit: Number(args.limit ?? 50),
    });
    return {
      total: page.total,
      balance: page.balance,
      movements: page.movements.map((m) => ({
        id: m.id,
        at: m.at.toISOString(),
        type: m.type,
        item: m.item,
        profile: m.profile && (!visible || visible.includes(m.profile.id)) ? m.profile : null,
        credits: m.credits,
        balanceAfter: m.balanceAfter,
      })),
    };
  },
});

export const CREDIT_ACTIONS: AccountAction[] = [getCredits, listCreditMovementsAction, ...PURCHASE_ACTIONS];
