import { api, ApiError, refreshSession, setAccessToken } from "../api";

const json = (status: number, body: unknown = {}) =>
  new Response(status === 204 ? null : JSON.stringify(body), { status });

describe("api client", () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    fetchMock.mockReset();
    setAccessToken(null);
  });

  const call = (index: number) => {
    const [url, init] = fetchMock.mock.calls[index] ?? [];
    return { url: String(url), init, headers: new Headers(init?.headers) };
  };

  it("sends JSON with the bearer token and never sends cookies to data routes", async () => {
    setAccessToken("token-1");
    fetchMock.mockResolvedValueOnce(json(200, { id: "w1" }));

    await expect(api("/workspaces", { body: { name: "Acme" } })).resolves.toEqual({
      id: "w1",
    });

    const { url, init, headers } = call(0);
    expect(url).toMatch(/\/api\/v1\/workspaces$/);
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("omit");
    expect(headers.get("authorization")).toBe("Bearer token-1");
  });

  it("refreshes once on 401 and retries the request with the new token", async () => {
    setAccessToken("expired");
    fetchMock
      .mockResolvedValueOnce(json(401))
      .mockResolvedValueOnce(json(200, { accessToken: "fresh" }))
      .mockResolvedValueOnce(json(204));

    await expect(api("/pages/1", { method: "DELETE" })).resolves.toBeUndefined();

    expect(call(1).url).toMatch(/\/auth\/refresh$/);
    expect(call(1).init?.credentials).toBe("include"); // the httpOnly cookie travels here only
    expect(call(2).headers.get("authorization")).toBe("Bearer fresh");
  });

  it("shares one refresh between concurrent callers", async () => {
    fetchMock.mockResolvedValue(json(200, { accessToken: "fresh" }));
    await expect(Promise.all([refreshSession(), refreshSession()])).resolves.toEqual([
      true,
      true,
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gives up when the session cannot be refreshed", async () => {
    fetchMock.mockResolvedValueOnce(
      json(401, { code: "UNAUTHORIZED", detail: "Sign in" }),
    );
    fetchMock.mockResolvedValueOnce(json(401));
    await expect(api("/workspaces")).rejects.toMatchObject({
      status: 401,
      message: "Sign in",
    });
  });

  it("maps problem responses to ApiError, preferring the first field error", async () => {
    fetchMock.mockResolvedValueOnce(
      json(400, {
        code: "VALIDATION_FAILED",
        detail: "Request validation failed",
        errors: [{ path: "password", message: "must contain a digit" }],
      }),
    );
    const error = await api("/auth/register", { body: {} }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({
      status: 400,
      code: "VALIDATION_FAILED",
      message: "password must contain a digit",
    });
  });

  it("reports an unreachable server as a NETWORK error", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(api("/workspaces")).rejects.toMatchObject({
      status: 0,
      code: "NETWORK",
    });
  });
});
