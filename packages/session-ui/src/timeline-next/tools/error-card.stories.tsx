import { For } from "solid-js"
import { ErrorCard } from "./error-card"

const docs = `### Overview
A failed tool call in the New timeline: the tool tagged Failed, open or closed.

### API
- Required: \`tool\` (tool id, e.g. patch, shell)
- Required: \`error\` (error string, copied in full)

### Behavior
- Collapsible; click header to expand/collapse.
- The copy button copies the full error text, keeping the \`Error:\` prefix, cause and body.
`

const samples: { tool: string; error: string; subtitle?: string; defaultOpen?: boolean }[] = [
  {
    tool: "shell",
    subtitle: "sleep 30",
    error: "Error: Tool execution interrupted",
  },
  {
    tool: "patch",
    error:
      "Error: patch verification failed: Failed to find expected lines in packages/session-ui/src/timeline/session-timeline.tsx",
    defaultOpen: true,
  },
  {
    tool: "read",
    error:
      "Error: File not found: /Users/davidhill/Documents/Local/opencode/packages/ui/src/components/does-not-exist.tsx",
  },
]

export default {
  title: "OpenCode/Timeline Next/Tools/Failure details",
  id: "next-tools-error-card",
  component: ErrorCard,
  tags: ["autodocs"],
  parameters: {
    docs: {
      description: {
        component: docs,
      },
    },
  },
  args: {
    tool: samples[0].tool,
    error: samples[0].error,
    subtitle: samples[0].subtitle,
    defaultOpen: false,
  },
  argTypes: {
    tool: {
      control: "select",
      options: ["patch", "shell", "read"],
    },
    error: {
      control: "text",
    },
    subtitle: {
      control: "text",
    },
  },
}

export const All = {
  render: (args: { tool: string; error: string; subtitle?: string; defaultOpen: boolean }) => {
    return (
      <div style="display: flex; flex-direction: column; gap: 12px; max-width: 720px;">
        <ErrorCard {...args} />
        <For each={samples.slice(1)}>
          {(item) => (
            <ErrorCard tool={item.tool} error={item.error} subtitle={item.subtitle} defaultOpen={item.defaultOpen} />
          )}
        </For>
      </div>
    )
  },
}