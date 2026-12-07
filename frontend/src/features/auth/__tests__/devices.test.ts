import { describe, expect, it } from "vitest";

import { deviceName } from "../devices-dialog";

describe("deviceName", () => {
  it("names the browser and the system, in that order of precedence", () => {
    const chrome =
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36";
    expect(deviceName(chrome)).toBe("Chrome on Windows");
    expect(deviceName(`${chrome} Edg/130.0`)).toBe("Edge on Windows");
    expect(
      deviceName(
        "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36",
      ),
    ).toBe("Chrome on Android");
    expect(
      deviceName(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605 Version/17 Safari/605",
      ),
    ).toBe("Safari on macOS");
  });

  it("falls back to what it was given", () => {
    expect(deviceName(null)).toBe("Unknown device");
    expect(deviceName("curl/8.0")).toBe("curl/8.0");
  });
});
