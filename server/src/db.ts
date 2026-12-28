import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "./generated/prisma/client.ts";
import { config } from "./config.ts";

const adapter = new PrismaPg({ connectionString: config.databaseUrl, max: 20 });

export const prisma = new PrismaClient({ adapter });

export type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Options for interactive transactions that may wait on row locks. */
export const lockingTxOptions = { maxWait: 10_000, timeout: 15_000 } as const;
