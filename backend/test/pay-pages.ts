import { createServer } from "node:http";
import type { StripeGateway } from "../src/modules/online/stripe.ts";
import { createFakeStripe } from "./fake-stripe.ts";

/*
 * Pay pages for the browser tests, in the place of Stripe's:
 *
 *   /<page>           what to pay, with the links below
 *   /<page>/card      pays by card, and sends the customer back
 *   /<page>/bank      starts a bank payment, and sends the customer back
 *   /<page>/arrived   days later: the bank has paid
 *   /<page>/refused   days later: the bank has not paid
 */
export function servePayPages(port: number): StripeGateway {
  const site = `http://localhost:${port}`;
  const fake = createFakeStripe({ site });

  createServer((request, response) => {
    const [, id = "", action] = (request.url ?? "").split("/");
    const goTo = (address: string) =>
      response.writeHead(303, { location: address }).end();
    try {
      const page = fake.pageAt(`${site}/${id}`);
      switch (action) {
        case "card":
          fake.payByCard(`${site}/${id}`);
          return goTo(page.paidUrl);
        case "bank":
          fake.payByBank(`${site}/${id}`);
          return goTo(page.paidUrl);
        case "arrived":
        case "refused":
          fake.bankSays(
            page.intentId ?? "",
            action === "refused" ? "The account has insufficient funds." : null,
          );
          return response.end("The bank has answered.");
        default:
          return response
            .writeHead(200, { "content-type": "text/html; charset=utf-8" })
            .end(
              `<!doctype html><html lang="en"><title>Pay page</title>
              <link rel="icon" href="data:,">
              <h1>${page.title}</h1><p>$${(page.amountCents / 100).toFixed(2)}</p>
              <p>${page.save?.words ?? ""}</p>
              <p><a href="/${id}/card">Pay by card</a></p>
              ${page.save ? "" : `<p><a href="/${id}/bank">Pay from a bank account</a></p>`}
              <p><a href="${page.backUrl}">Back</a></p></html>`,
            );
      }
    } catch (error) {
      return response.writeHead(400).end(String(error));
    }
  }).listen(port, "localhost");

  return fake.gateway;
}
