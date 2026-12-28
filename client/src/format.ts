const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

/** All amounts arrive from the server as integer cents. */
export const money = (cents: number) => usd.format(cents / 100);

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });
export const dateTime = (iso: string) => dateFmt.format(new Date(iso));
