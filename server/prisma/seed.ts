/**
 * Seed data: demo products plus two accounts.
 * The passwords below are local test values for this demo app only.
 *   admin@shop.test / admin12345   (role ADMIN: can move orders to SHIPPED / DELIVERED)
 *   demo@shop.test  / demo12345    (role CUSTOMER)
 */
import bcrypt from "bcryptjs";
import { prisma } from "../src/db.ts";

const img = (seed: string) => `https://picsum.photos/seed/${seed}/600/400`;

const products = [
  { name: "Ceramic Pour-Over Coffee Set", description: "Dripper, carafe and two cups in matte white stoneware.", priceCents: 4800, stock: 25, imageUrl: img("pourover") },
  { name: "Wool Throw Blanket", description: "Soft merino blend, 130 × 170 cm, charcoal herringbone.", priceCents: 7900, stock: 12, imageUrl: img("blanket") },
  { name: "Linen Tea Towels (set of 3)", description: "Stonewashed linen in sage, oat and rust.", priceCents: 2400, stock: 40, imageUrl: img("towels") },
  { name: "Cast Iron Skillet 26 cm", description: "Pre-seasoned, oven safe, works on induction.", priceCents: 5500, stock: 8, imageUrl: img("skillet") },
  { name: "Beeswax Candle Trio", description: "Hand-poured pillar candles, about 30 hours each.", priceCents: 1900, stock: 60, imageUrl: img("candles") },
  { name: "Walnut Cutting Board", description: "End-grain walnut, 40 × 28 cm, finished with food-safe oil.", priceCents: 8900, stock: 5, imageUrl: img("board") },
  { name: "Glass Storage Jars (set of 4)", description: "Airtight borosilicate jars with bamboo lids.", priceCents: 3200, stock: 30, imageUrl: img("jars") },
  { name: "Handwoven Market Basket", description: "Seagrass basket with leather handles.", priceCents: 4200, stock: 3, imageUrl: img("basket") },
  { name: "Enamel Kettle", description: "1.7 L stovetop kettle, cream enamel over steel.", priceCents: 6400, stock: 10, imageUrl: img("kettle") },
  { name: "Stoneware Dinner Plates (set of 4)", description: "Reactive glaze, dishwasher safe, 27 cm.", priceCents: 6800, stock: 15, imageUrl: img("plates") },
  { name: "Limited Edition Print", description: "Signed risograph print, A3. Only one left.", priceCents: 12000, stock: 1, imageUrl: img("print") },
  { name: "Copper Measuring Cups", description: "Set of four nesting cups. Back soon.", priceCents: 3600, stock: 0, imageUrl: img("copper") },
];

async function main() {
  const accounts = [
    { email: "admin@shop.test", name: "Shop Admin", password: "admin12345", role: "ADMIN" as const },
    { email: "demo@shop.test", name: "Demo Customer", password: "demo12345", role: "CUSTOMER" as const },
  ];
  for (const a of accounts) {
    const passwordHash = await bcrypt.hash(a.password, 10);
    await prisma.user.upsert({
      where: { email: a.email },
      update: {},
      create: { email: a.email, name: a.name, role: a.role, passwordHash, cart: { create: {} } },
    });
  }

  if ((await prisma.product.count()) === 0) {
    await prisma.product.createMany({ data: products });
    console.log(`Seeded ${products.length} products.`);
  } else {
    console.log("Products already present; skipped.");
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
