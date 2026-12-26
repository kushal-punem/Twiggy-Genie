import { getToolName, isToolUIPart } from "ai";
import type { GenieMessage } from "@/agent/genie";
import type { Cart, Order } from "./api";
import { OrderCard } from "./order-card";
import { Icon } from "./icon";
import { Bill, BillLines, BillTotal } from "./bill";
import { describeStep, foundDishes } from "./trace";

type Preview = Cart & { address: string };
type Props = {
  message: GenieMessage;
  orders: Order[];
  /** The tool call whose preview a "yes" would order now, if any. */
  currentPreview: string | null;
  onOrderChange: () => void;
  /** Left out while the reply is still being written, or when no voice can read it. */
  onListen?: () => void;
  isSpeaking: boolean;
};

export function Message({
  message,
  orders,
  currentPreview,
  onOrderChange,
  onListen,
  isSpeaking,
}: Props) {
  if (message.role === "user") {
    return (
      <li className="max-w-[85%] justify-self-end rounded-[20px] rounded-br-sm bg-secondary px-4 py-2.5 break-words whitespace-pre-wrap text-on-secondary">
        <span className="sr-only">You: </span>
        {message.parts.map((part) => (part.type === "text" ? part.text : ""))}
      </li>
    );
  }
  return (
    <li className="grid gap-x-3 sm:grid-cols-[2rem_minmax(0,1fr)]">
      <span className="hidden size-8 place-items-center rounded-full bg-primary-container text-on-primary-container sm:grid">
        <Icon name="restaurant" className="size-4" />
      </span>
      <div className="grid min-w-0 justify-items-start gap-2">
        <span className="sr-only">Genie: </span>
        {message.parts.map((part, index) => {
          if (part.type === "text") return <Prose key={index} text={part.text} />;
          if (!isToolUIPart(part)) return null;
          const tool = getToolName(part);
          const output =
            part.state === "output-available"
              ? part.output
              : part.state === "output-error"
                ? { error: { message: "Something went wrong with this step." } }
                : undefined;
          return (
            <div key={part.toolCallId} className="grid w-full gap-2">
              <ToolStep tool={tool} input={part.input} output={output} />
              <ToolCard
                tool={tool}
                output={output}
                orders={orders}
                isCurrent={part.toolCallId === currentPreview}
                onOrderChange={onOrderChange}
              />
            </div>
          );
        })}
        {onListen && (
          <button className="button-text -my-1" onClick={onListen}>
            <Icon name={isSpeaking ? "stop" : "speaker"} className="size-4" />
            {isSpeaking ? "Stop" : "Listen"}
          </button>
        )}
      </div>
    </li>
  );
}

/** Models sometimes write **bold** even when asked for plain text. Everything else stays as is. */
function Prose({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <p className="max-w-prose rounded-[20px] rounded-bl-sm bg-container px-4 py-2.5 break-words whitespace-pre-wrap">
      {text
        .trim()
        .split(/\*\*(.+?)\*\*/g)
        .map((piece, index) => (index % 2 === 1 ? <strong key={index}>{piece}</strong> : piece))}
    </p>
  );
}

function ToolStep({ tool, input, output }: { tool: string; input: unknown; output: unknown }) {
  const { title, result, failed } = describeStep(tool, input, output);
  const dishes = foundDishes(tool, output);
  const inputs = Object.entries((input ?? {}) as Record<string, unknown>);
  return (
    <details className="max-w-prose text-sm text-muted">
      <summary className="cursor-pointer py-0.5 ">
        <span className={failed ? "text-error" : "font-medium"}>
          {title}
          {output === undefined && "…"}
        </span>
        {result && <span>. {result}</span>}
      </summary>
      <div className="my-1 ml-1 grid gap-0.5 border-l-2 border-outline-variant pl-3 text-xs break-words">
        <p>
          Tool: <code>{tool}</code>
        </p>
        {inputs.map(([name, value]) => (
          <p key={name}>
            {name}: <code>{typeof value === "string" ? value : JSON.stringify(value)}</code>
          </p>
        ))}
        {dishes.length > 0 && (
          <ul className="mt-1 list-disc pl-4">
            {dishes.map((dish, index) => (
              <li key={index}>{dish}</li>
            ))}
          </ul>
        )}
      </div>
    </details>
  );
}

type CardProps = Pick<Props, "orders" | "onOrderChange"> & {
  tool: string;
  output: unknown;
  isCurrent: boolean;
};

/** What the user must see in full, straight from the server and not in the model's words. */
function ToolCard({ tool, output, orders, isCurrent, onOrderChange }: CardProps) {
  if (!output || "error" in (output as object)) return null;
  if (tool === "preview_order")
    return <PreviewCard preview={output as Preview} isCurrent={isCurrent} />;
  if (tool === "place_order") {
    const { order } = output as { order?: Order };
    // The saved copy is from the moment of ordering, so show only the live one.
    const live = orders.find(({ order_id }) => order_id === order?.order_id);
    if (live) return <OrderCard order={live} onChange={onOrderChange} />;
  }
  return null;
}

function PreviewCard({ preview, isCurrent }: { preview: Preview; isCurrent: boolean }) {
  return (
    <Bill
      tone={isCurrent ? "draft" : "old"}
      title={preview.restaurant?.name ?? "Your order"}
      status={isCurrent ? "Draft bill. Nothing is ordered yet." : "Earlier draft."}
    >
      <BillLines items={preview.items} />
      <BillTotal total={preview.total} />
      <p className="mt-1">
        To {preview.address}, in about {preview.eta_minutes} min
      </p>
    </Bill>
  );
}
