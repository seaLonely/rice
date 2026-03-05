# Core API Specification

## Overview

This document defines the core data types and interfaces used throughout the AI Playwright Recorder project.

## Step Graph

The Step Graph is the fundamental data structure representing a test case. It models browser automation flows as a directed graph of nodes.

### Schema

```typescript
type StepGraph = {
  case_id: string;
  version: number;
  start_url: string;
  goal: string;
  nodes: Node[];
  metadata: {
    browser: 'chrome';
    author?: string;
    tags: string[];
  };
};
```

### Node Types

Each node represents a single browser action:

```typescript
type Node = {
  node_id: string;
  action: 'navigate' | 'click' | 'type' | 'select' | 'wait' | 'assert_hint';
  target?: {
    candidates: SelectorCandidate[];
  };
  input?: string | null;
  expected_state_hint?: {
    url_contains?: string;
    text_contains?: string;
  };
  context?: {
    url?: string;
    title?: string;
    dom_digest?: string;
    screenshot_ref?: string;
  };
  next: string[];  // Array of node_id references
};
```

### Action Types

| Action | Description | Parameters |
|--------|-------------|------------|
| `navigate` | Navigate to a URL | - |
| `click` | Click an element | `target` required |
| `type` | Type text into an element | `target`, `input` required |
| `select` | Select an option | `target`, `input` required |
| `wait` | Wait for a condition | - |
| `assert_hint` | Assert page state | `expected_state_hint` |

### Selector Candidates

Elements can be identified using multiple selector strategies:

```typescript
type SelectorCandidate = {
  type: 'role' | 'text' | 'css' | 'xpath';
  value: string;
};
```

| Type | Description | Example |
|------|-------------|---------|
| `role` | ARIA role selector | `button[type="submit"]` |
| `text` | Text content selector | `:has-text("Login")` |
| `css` | CSS selector | `input#username` |
| `xpath` | XPath selector | `//button[@type='submit']` |

## Bundle Format

Test cases can be exported/imported as JSON bundles:

```typescript
type CaseBundle = {
  version: 1;
  exported_at: string;
  step_graph: StepGraph;
  secrets: string[];  // Keys to exclude from export
};
```

### Export Rules

- Secrets are identified by key patterns: `password`, `token`, `cookie`, `secret`, `key`
- Secrets are stored in a separate `secrets` array
- On import, secrets are prompted from user

## Type Validation

```typescript
// Parse with validation
function parseStepGraph(input: unknown): StepGraph;

// Safe parse (returns Result)
function safeParseStepGraph(input: unknown): Result<StepGraph, ZodError>;
```

## Usage

```typescript
import { parseStepGraph, type StepGraph, type Node } from '@pkg/core';

// Validate input
const graph = parseStepGraph(jsonInput);

// Access nodes
for (const node of graph.nodes) {
  console.log(`${node.action}: ${node.target?.candidates?.[0]?.value}`);
}
```

---

*Last updated: 2026-02-24*
