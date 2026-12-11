import { describe, expect, it } from "vitest";
import { detectProviderFromUrl, getProvider } from "./providers";

describe("detectProviderFromUrl", () => {
  it("matches Walmart subdomains", () => {
    expect(detectProviderFromUrl("https://www.walmart.com/orders")?.id).toBe("walmart");
    expect(detectProviderFromUrl("https://walmart.com/")?.id).toBe("walmart");
  });

  it("matches Amazon, Costco, and Target", () => {
    expect(detectProviderFromUrl("https://www.amazon.com/gp/css/order-history")?.id).toBe("amazon");
    expect(detectProviderFromUrl("https://www.costco.com/myaccount")?.id).toBe("costco");
    expect(detectProviderFromUrl("https://www.target.com/orders")?.id).toBe("target");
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
