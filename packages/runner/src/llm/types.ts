export interface Message {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatResponse {
  content: string;
  usage?: { tokens: number };
}

export interface LLMProvider {
  name: string;
  chatCompletion(messages: Message[]): Promise<ChatResponse>;
}

export interface LLMConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  temperature?: number;
}
