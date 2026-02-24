import { describe, expect, it, vi } from "vitest";
import { MinimaxProvider, createMinimaxProvider } from "../src/llm/minimaxProvider";
import type { Message } from "../src/llm/types";

describe("MinimaxProvider", () => {
  const mockApiKey = "sk-test-key";
  const mockMessages: Message[] = [
    { role: "system", content: "You are a helpful assistant." },
    { role: "user", content: "Hello!" },
  ];

  it("creates provider with API key", () => {
    const provider = createMinimaxProvider(mockApiKey);
    expect(provider.name).toBe("minimax");
  });

  it("has correct default configuration", () => {
    const provider = new MinimaxProvider({ apiKey: mockApiKey });
    expect(provider.name).toBe("minimax");
  });

  it("handles custom base URL and model", () => {
    const provider = new MinimaxProvider({
      apiKey: mockApiKey,
      baseUrl: "https://custom.api.com/v1",
      model: "custom-model",
    });
    expect(provider).toBeDefined();
  });

  it("parses successful API response", async () => {
    // Mock fetch for testing
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: () =>
        Promise.resolve({
          choices: [{ message: { content: "Hello there!" } }],
          usage: { total_tokens: 50 },
        }),
    });
    global.fetch = mockFetch;

    const provider = new MinimaxProvider({ apiKey: mockApiKey });
    const result = await provider.chatCompletion(mockMessages);

    expect(result.content).toBe("Hello there!");
    expect(result.usage?.tokens).toBe(50);
    expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining("/chat/completions"),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer sk-test-key",
        }),
      })
    );
  });

  it("handles API error response", async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      statusText: "Unauthorized",
      text: () => Promise.resolve('{"error": "Invalid API key"}'),
    });
    global.fetch = mockFetch;

    const provider = new MinimaxProvider({ apiKey: mockApiKey });

    await expect(provider.chatCompletion(mockMessages)).rejects.toThrow(
      "Minimax API error"
    );
  });
});
