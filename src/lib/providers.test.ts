import { describe, expect, it } from "vitest";
import {
  detectProviderFromUrl,
  getProvider,
  isOnExpectedPage,
} from "./providers";

describe("detectProviderFromUrl", () => {
  it("matches Walmart subdomains", () => {
    expect(detectProviderFromUrl("https://www.walmart.com/orders")?.id).toBe(
      "walmart"
    );
    expect(detectProviderFromUrl("https://walmart.com/")?.id).toBe("walmart");
  });

  it("matches Amazon, Costco, and Target", () => {
    expect(
      detectProviderFromUrl("https://www.amazon.com/gp/css/order-history")?.id
    ).toBe("amazon");
    expect(detectProviderFromUrl("https://www.costco.com/myaccount")?.id).toBe(
      "costco"
    );
    expect(detectProviderFromUrl("https://www.target.com/orders")?.id).toBe(
      "target"
    );
  });

  it("returns null for unrelated or invalid URLs", () => {
    expect(detectProviderFromUrl("https://example.com")).toBeNull();
    expect(detectProviderFromUrl("https://notwalmart.com")).toBeNull();
    expect(detectProviderFromUrl("not a url")).toBeNull();
    expect(detectProviderFromUrl(undefined)).toBeNull();
  });

  it("retrieves a provider by ID", () => {
    expect(getProvider("walmart").name).toBe("Walmart");
  });
});

describe("isOnExpectedPage", () => {
  it.each([
    ["amazon", "https://www.amazon.com/your-orders/orders?timeFilter=last30"],
    ["amazon", "https://www.amazon.com/gp/css/order-history"],
    [
      "amazon",
      "https://www.amazon.com/gp/your-account/order-details?orderID=111",
    ],
    ["walmart", "https://www.walmart.com/orders"],
    ["walmart", "https://www.walmart.com/orders/12345"],
    [
      "costco",
      "https://www.costco.com/myaccount/#/app/4900eb1f-0c10-4bd9-99c3-c59e6c1ecebf/ordersandpurchases",
    ],
    ["target", "https://www.target.com/orders"],
  ] as const)("accepts expected %s URL %s", (providerId, url) => {
    expect(isOnExpectedPage(getProvider(providerId), url)).toBe(true);
  });

  it.each([
    ["amazon", "https://www.amazon.com/"],
    ["amazon", "https://www.amazon.com/ap/signin"],
    ["amazon", "https://www.amazon.com/nojavascript"],
    ["amazon", "https://www.amazon.com/cpe/yourpayments/transactions"],
    ["amazon", "https://aws.amazon.com/your-orders/orders"],
    ["amazon", "http://www.amazon.com/your-orders/orders"],
    ["amazon", "https://www.amazon.com/your-orders/orders-fake"],
    ["walmart", "https://www.walmart.com/"],
    ["walmart", "https://www.walmart.com/orders-other"],
    ["costco", "https://www.costco.com/"],
    ["costco", "https://www.costco.com/LogonForm"],
    ["target", "https://www.target.com/"],
    ["amazon", undefined],
    ["amazon", ""],
    ["amazon", "not a url"],
  ] as const)("rejects unexpected %s URL %s", (providerId, url) => {
    expect(isOnExpectedPage(getProvider(providerId), url)).toBe(false);
  });
});
