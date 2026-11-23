// Launch with the full catalog, but do not take orders at sample prices.
export function orderRequestsEnabled() {
  return process.env.GLOVA_ENABLE_ORDER_REQUESTS === "true";
}
