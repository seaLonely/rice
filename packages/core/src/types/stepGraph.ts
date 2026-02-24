import { z } from "zod";

const NodeSchema = z.object({
  node_id: z.string(),
  action: z.enum(["navigate", "click", "type", "select", "wait", "assert_hint"]),
  target: z.object({
    candidates: z.array(
      z.object({
        type: z.enum(["role", "text", "css", "xpath"]),
        value: z.string(),
      })
    ).optional(),
  }).optional(),
  input: z.string().nullable().optional(),
  expected_state_hint: z.object({
    url_contains: z.string().optional(),
    text_contains: z.string().optional(),
  }).optional(),
  context: z.object({
    url: z.string().optional(),
    title: z.string().optional(),
    dom_digest: z.string().optional(),
    screenshot_ref: z.string().optional(),
  }).optional(),
  next: z.array(z.string()),
});

const StepGraphSchema = z.object({
  case_id: z.string(),
  version: z.number().int().positive(),
  start_url: z.string().url(),
  goal: z.string().min(1),
  nodes: z.array(NodeSchema),
  metadata: z.object({
    browser: z.literal("chrome"),
    author: z.string().optional(),
    tags: z.array(z.string()),
  }),
});

export type StepGraph = z.infer<typeof StepGraphSchema>;
export type Node = z.infer<typeof NodeSchema>;

export function parseStepGraph(input: unknown) {
  return StepGraphSchema.parse(input);
}

export function safeParseStepGraph(input: unknown) {
  return StepGraphSchema.safeParse(input);
}
