import { beforeEach, expect, it, vi } from "vitest";
import { deliverEditionAlerts, pushEndpoint } from "./edition-push";

const { send, rpc } = vi.hoisted(() => ({ send: vi.fn(), rpc: vi.fn() }));
vi.mock("web-push", () => ({ default: { sendNotification: send } }));
vi.mock("./supabase", () => ({ createSupabaseAdminClient: () => ({ rpc }) }));

beforeEach(() => {
  vi.stubEnv("VAPID_PUBLIC_KEY", "public");
  vi.stubEnv("VAPID_PRIVATE_KEY", "private");
  vi.stubEnv("VAPID_SUBJECT", "https://example.org");
  vi.stubEnv("ALLOWED_READER_EMAILS", "reader@example.org");
  send.mockReset();
  rpc.mockReset().mockResolvedValueOnce({ data: [{
    run_id: "run", device_id: "device", locale: "pl", email: "reader@example.org",
    endpoint: "https://web.push.apple.com/token", keys: { p256dh: "a".repeat(87), auth: "b".repeat(22) },
  }] }).mockResolvedValue({});
});

it("limits push destinations to supported HTTPS providers", () => {
  expect(pushEndpoint.safeParse("https://web.push.apple.com/token").success).toBe(true);
  expect(pushEndpoint.safeParse("https://example.org/token").success).toBe(false);
  expect(pushEndpoint.safeParse("http://web.push.apple.com/token").success).toBe(false);
});
it("sends only edition and locale and confirms delivery", async () => {
  await deliverEditionAlerts();
  expect(JSON.parse(send.mock.calls[0][1])).toEqual({ edition: "run", locale: "pl" });
  expect(rpc).toHaveBeenLastCalledWith("finish_edition_alert", { p_run: "run", p_device: "device", p_expired: false });
});
it("requests six hours of storage for temporarily offline devices", async () => {
  await deliverEditionAlerts();
  expect(send.mock.calls[0][2].TTL).toBe(6 * 60 * 60);
});
it("removes expired subscriptions", async () => {
  send.mockRejectedValueOnce({statusCode:410});
  await deliverEditionAlerts();
  expect(rpc).toHaveBeenLastCalledWith("finish_edition_alert", expect.objectContaining({p_expired:true}));
});
it("keeps a temporary failure eligible for retry", async () => {
  send.mockRejectedValueOnce({statusCode:503});
  await deliverEditionAlerts();
  expect(rpc).toHaveBeenCalledTimes(1);
});
it("does not deliver after reader access is removed", async () => {
  vi.stubEnv("ALLOWED_READER_EMAILS", "");
  await deliverEditionAlerts();
  expect(send).not.toHaveBeenCalled();
});
