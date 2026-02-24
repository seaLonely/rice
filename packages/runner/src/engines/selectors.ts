import type { SelectorCandidate } from "./types";

export function toPlaywrightSelector(candidate: SelectorCandidate): string {
  switch (candidate.type) {
    case "role":
      // Convert ARIA role to CSS selector
      return `[role="${candidate.value}"]`;
    case "text":
      // Use :has-text() pseudo-class
      return `:has-text("${candidate.value}")`;
    case "css":
      return candidate.value;
    case "xpath":
      // Playwright supports xpath natively
      return `xpath=${candidate.value}`;
    default:
      return candidate.value;
  }
}

export async function findWorkingSelector(
  page: any,
  candidates: SelectorCandidate[]
): Promise<string> {
  for (const candidate of candidates) {
    try {
      const selector = toPlaywrightSelector(candidate);
      const element = await page.$(selector);
      if (element) {
        return selector;
      }
    } catch (error) {
      // Try next candidate
      continue;
    }
  }
  throw new Error(
    `No working selector found. Tried: ${candidates.map((c) => c.value).join(", ")}`
  );
}
