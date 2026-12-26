"use client";

import type { UseChatHelpers } from "@ai-sdk/react";
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { isToolUIPart } from "ai";
import { pendingConfirmation, textOf } from "@/agent/gate";
import type { GenieMessage } from "@/agent/genie";
import { replyLanguage } from "@/agent/language";
import { mealAt } from "@/domain/mealtime";
import { chatErrorMessage, type Order } from "./api";
import type { Dictation } from "./dictation";
import { Icon } from "./icon";
import { Message } from "./message";
import { useVoice } from "./use-voice";

const MAX_LENGTH = 1000;
const IDEAS = ["Something spicy under ₹300 in 30 minutes", "Kuch teekha mangwa do, 300 ke andar"];

const VOICE_STATUS: Partial<Record<Dictation, string>> = {
  listening: "Listening… Tap the square when you're done.",
  transcribing: "Writing down what you said…",
};

type Props = {
  chat: UseChatHelpers<GenieMessage>;
  busy: boolean;
  orders: Order[];
  onSend: (text: string) => void;
  onOrderChange: () => void;
};

export function Chat({ chat, busy, orders, onSend, onOrderChange }: Props) {
  const { messages, error } = chat;
  const [draft, setDraft] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  // Spoken words only fill the box. A misheard one can't order anything until the user sends it.
  const addSpoken = useCallback((text: string) => {
    setDraft((typed) => `${typed.trimEnd()} ${text}`.trim().slice(0, MAX_LENGTH));
    box.current?.focus();
  }, []);
  const voice = useVoice(addSpoken);
  const meal = mealAt(new Date()).name;
  const awaitingYes = !busy && pendingConfirmation(messages) !== null;

  const currentPreview =
    pendingConfirmation(messages) === null
      ? null
      : (messages
          .flatMap(({ parts }) => parts)
          .filter(isToolUIPart)
          .findLast((part) => part.type === "tool-preview_order")?.toolCallId ?? null);

  useEffect(() => {
    // Braces matter: newer browsers return a promise here, and React would call it as a cleanup.
    end.current?.scrollIntoView({ block: "end" });
  }, [messages, busy, error]);

  const submit = (event?: FormEvent) => {
    event?.preventDefault();
    if (busy || !draft.trim()) return;
    voice.stopSpeaking();
    onSend(draft.trim());
    setDraft("");
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // Enter also accepts a suggestion in Hindi and other input keyboards. Don't send then.
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    submit();
  };

  return (
    <section aria-label="Chat with Genie" className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="mx-auto grid max-w-3xl gap-4">
          {messages.length === 0 && (
            <div className="grid justify-items-start gap-3 py-8">
              <h2 className="heading text-[2rem] leading-tight">
                What do you feel like for {meal}?
              </h2>
              {[`Suggest something for ${meal}`, ...IDEAS].map((idea) => (
                <button
                  key={idea}
                  className="button-tonal py-2 text-left whitespace-normal"
                  disabled={busy}
                  onClick={() => onSend(idea)}
                >
                  {idea}
                </button>
              ))}
            </div>
          )}
          <ol className="grid grid-cols-[minmax(0,1fr)] gap-4">
            {messages.map((message) => {
              const text = textOf(message);
              const finished = !busy || message !== messages.at(-1);
              const canListen = message.role === "assistant" && finished && text.trim() !== "";
              const isSpeaking = voice.speaking === message.id;
              return (
                <Message
                  key={message.id}
                  message={message}
                  orders={orders}
                  currentPreview={currentPreview}
                  onOrderChange={onOrderChange}
                  isSpeaking={isSpeaking}
                  onListen={
                    canListen && voice.canSpeak(text)
                      ? () => (isSpeaking ? voice.stopSpeaking() : voice.speak(message.id, text))
                      : undefined
                  }
                />
              );
            })}
          </ol>
          {busy && (
            <p role="status" className="animate-pulse text-muted">
              Genie is working on it…
            </p>
          )}
          {error && (
            <p role="alert" className="text-error">
              {chatErrorMessage(error)}
            </p>
          )}
          {awaitingYes && (
            <div className="flex flex-wrap justify-end gap-2">
              <button className="button-filled" onClick={() => onSend("Yes")}>
                Yes, place the order
              </button>
              <button className="button-tonal" onClick={() => onSend("No")}>
                Not now
              </button>
            </div>
          )}
          <div ref={end} />
        </div>
      </div>
      <form onSubmit={submit} className="p-3 sm:px-6 sm:pb-5">
        <p role="status" className="mx-auto max-w-3xl px-6 text-sm text-muted not-empty:pb-2">
          {VOICE_STATUS[voice.state] ?? voice.notice}
        </p>
        <div className="mx-auto flex max-w-3xl items-end gap-2">
          <textarea
            ref={box}
            aria-label="Message Genie"
            placeholder={
              messages.length > 0 ? "Ask for a change or more food" : "Spicy, under ₹300"
            }
            rows={1}
            maxLength={MAX_LENGTH}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={onKeyDown}
            className="field field-sizing-content max-h-40 resize-none rounded-[28px] border-transparent bg-container px-6 py-4 placeholder:text-muted"
          />
          <button
            type="button"
            aria-label={voice.state === "listening" ? "Stop recording" : "Speak your message"}
            className={`${voice.state === "listening" ? "button-filled" : "button-tonal"} size-14 shrink-0 px-0`}
            disabled={
              !voice.canDictate || voice.state === "starting" || voice.state === "transcribing"
            }
            onClick={() => {
              const said = messages.filter(({ role }) => role === "user").map(textOf);
              voice.toggleMicrophone(replyLanguage(said));
            }}
          >
            <Icon name={voice.state === "listening" ? "stop" : "mic"} />
          </button>
          <button
            aria-label="Send"
            className="button-filled size-14 shrink-0 px-0"
            disabled={busy || !draft.trim()}
          >
            <Icon name="send" />
          </button>
        </div>
      </form>
    </section>
  );
}
