import type { LLMProvider, Message, ChatResponse, LLMConfig } from "./types";

export class MinimaxProvider implements LLMProvider {
  name = "minimax";
  private apiKey: string;
  private baseUrl: string;
  private model: string;
  private temperature: number;

  constructor(config: LLMConfig) {
    this.apiKey = config.apiKey;
    this.baseUrl = config.baseUrl || "https://api.minimaxi.chat/v1";
    this.model = config.model || "abab6.5s-chat";
    this.temperature = config.temperature ?? 0.1;
  }

  async chatCompletion(messages: Message[]): Promise<ChatResponse> {
    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        temperature: this.temperature,
        stream: false,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(
        `Minimax API error: ${response.status} ${response.statusText} - ${errorText}`
      );
    }

    const data = await response.json();
    return {
      content: data.choices?.[0]?.message?.content || "",
      usage: data.usage
        ? {
            tokens: data.usage.total_tokens || 0,
          }
        : undefined,
    };
  }
}

export function createMinimaxProvider(apiKey: string): MinimaxProvider {
  return new MinimaxProvider({ apiKey });
}
