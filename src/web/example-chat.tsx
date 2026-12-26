"use client";

import { useState } from "react";
import { Bill, BillLines, BillTotal } from "./bill";
import { LogoMark } from "./logo";

/** A real dish, restaurant and delivery time, so the example is something Genie can really serve. */
const ITEMS = [
  { dish_id: "D2114", name: "Mysore Masala Dosa (Regular)", quantity: 1, line_total: 272 },
];

const CHATS = [
  {
    language: "English",
    lang: "en",
    ask: "Something spicy under 300, in 30 minutes",
    reply:
      "I've added a Mysore Masala Dosa from Sweet Corner 85. It's ₹272 and arrives in 19 minutes. Shall I place the order?",
    yes: "Yes",
  },
  {
    language: "Hinglish",
    lang: "hi-Latn",
    ask: "Kuch teekha mangwa do, 300 ke andar, 30 minute mein",
    reply:
      "Maine Sweet Corner 85 se Mysore Masala Dosa add kar diya hai. Total ₹272 hai aur 19 minute mein aa jayega. Kya main order place kar doon?",
    yes: "Haan, kar do",
  },
  {
    language: "हिंदी",
    lang: "hi",
    ask: "कुछ तीखा मंगा दो, 300 के अंदर, 30 मिनट में",
    reply:
      "मैंने Sweet Corner 85 से Mysore Masala Dosa जोड़ दिया है। कुल ₹272 है और यह 19 मिनट में आ जाएगा। क्या मैं ऑर्डर कर दूँ?",
    yes: "हाँ, कर दो",
  },
];

/** The same order in three languages. The visitor picks one. */
export function ExampleChat() {
  const [chosen, setChosen] = useState(0);
  const { ask, reply, yes, lang } = CHATS[chosen];
  return (
    <figure className="grid gap-4 rounded-[28px] rounded-bl-md bg-pane p-4 text-ink sm:p-5">
      <figcaption className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm text-muted">Example order</span>
        <span className="flex gap-1" role="group" aria-label="Language of the example">
          {CHATS.map(({ language }, index) => (
            <button
              key={language}
              type="button"
              aria-pressed={index === chosen}
              className="button min-h-9 px-3 aria-pressed:bg-primary aria-pressed:text-on-primary"
              onClick={() => setChosen(index)}
            >
              {language}
            </button>
          ))}
        </span>
      </figcaption>
      {/* A new key replays the arrival in the chosen language. */}
      <div key={lang} lang={lang} className="grid min-h-[27rem] content-start gap-3">
        <p className="served-600 max-w-[85%] justify-self-end rounded-[20px] rounded-br-sm bg-secondary px-4 py-2.5 text-on-secondary">
          {ask}
        </p>
        <div className="relative flex gap-2.5">
          <LogoMark className="served-1000 size-7" />
          <span
            aria-hidden
            className="typing absolute top-0 left-9.5 flex gap-1 rounded-[20px] rounded-tl-sm bg-container px-4 py-4"
          >
            {[0, 1, 2].map((dot) => (
              <span key={dot} className="size-2 rounded-full bg-muted" />
            ))}
          </span>
          <p className="served-2000 rounded-[20px] rounded-tl-sm bg-container px-4 py-2.5">
            {reply}
          </p>
        </div>
        {/* The placed order covers the draft once the user has said yes. */}
        <div lang="en" className="grid *:col-start-1 *:row-start-1">
          <div className="served-2500" aria-hidden>
            <Bill tone="draft" title="Sweet Corner 85" status="Draft bill. Nothing is ordered yet.">
              <BillLines items={ITEMS} />
              <BillTotal total={272} />
            </Bill>
          </div>
          <div className="served-4500 grid">
            <Bill tone="placed" title="Sweet Corner 85" status="Order placed. Arriving in 19 min.">
              <BillLines items={ITEMS} />
              <Ride />
            </Bill>
          </div>
        </div>
        <p className="served-3700 justify-self-end rounded-[20px] rounded-br-sm bg-secondary px-4 py-2.5 text-on-secondary">
          {yes}
        </p>
      </div>
    </figure>
  );
}

/** The delivery, riding from the restaurant to the door. */
function Ride() {
  return (
    <div aria-hidden className="relative mt-3 h-9">
      <div className="absolute inset-x-0 bottom-0 h-1 rounded-full bg-current/20" />
      <div className="road absolute inset-x-0 bottom-0 h-1 rounded-full bg-primary" />
      <svg viewBox="0 0 48 36" className="ride absolute bottom-0.5 h-8 w-10" fill="none">
        <rect x="3" y="6" width="15" height="13" rx="2.5" className="fill-turmeric" />
        <path
          d="M5 27q0-7 8-7h13l3 6h6L31 8h6"
          className="stroke-primary"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx="11"
          cy="29"
          r="4.5"
          className="fill-primary-container stroke-primary"
          strokeWidth="3"
        />
        <circle
          cx="38"
          cy="29"
          r="4.5"
          className="fill-primary-container stroke-primary"
          strokeWidth="3"
        />
      </svg>
    </div>
  );
}
