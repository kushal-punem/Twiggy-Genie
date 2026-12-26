import Link from "next/link";
import { CopyText } from "./copy-text";
import { DietDemo } from "./diet-demo";
import { HeaderDoors, MainDoors } from "./doors";
import { ExampleChat } from "./example-chat";
import { Leaf } from "./leaf";
import { Logo } from "./logo";
import { claudeCommand, REPO, SITE } from "./site";
import { ThemeToggle } from "./theme-toggle";
import { YesDemo } from "./yes-demo";

const WRAP = "mx-auto w-full max-w-6xl px-5 sm:px-8";
const H2 = "heading text-[2rem] leading-[1.08] sm:text-[2.75rem]";

const STEPS = [
  {
    title: "Say what you want",
    text: "Type it, or tap the microphone and speak. A dish, a mood or a price is enough.",
  },
  {
    title: "Check the bill",
    text: "Genie picks a dish and shows the restaurant, total and delivery time.",
  },
  {
    title: "Say yes",
    text: "Then it orders, and you can follow the delivery on the same screen.",
  },
];

export function Landing() {
  return (
    <>
      <header className="sticky top-0 z-10 bg-surface">
        <nav aria-label="Main" className={`${WRAP} flex items-center gap-1 py-3 sm:gap-2`}>
          <Link href="/" className="mr-auto">
            <Logo />
          </Link>
          <a href="#how" className="button-text max-md:hidden">
            How it works
          </a>
          <a href="#assistants" className="button-text max-md:hidden">
            Use it from Claude Code
          </a>
          <ThemeToggle />
          <HeaderDoors />
        </nav>
      </header>
      <main className="flex-1 overflow-x-clip">
        <section
          className={`${WRAP} grid items-center gap-x-14 gap-y-12 pt-8 pb-20 sm:pt-14 lg:grid-cols-[1.05fr_1fr] lg:pb-28`}
        >
          <div className="grid gap-6">
            <h1 className="heading text-[2.75rem] leading-[1.02] sm:text-[4.25rem]">
              Say what you feel like eating. Genie orders it when you say yes.
            </h1>
            <p className="max-w-[34rem] text-lg leading-7 text-muted">
              Type or speak, in English, <span lang="hi">हिंदी</span> or Hinglish. Genie finds food
              that fits your diet, allergies and budget, and shows you the bill first.
            </p>
            <MainDoors />
            <p className="max-w-[34rem] text-sm text-muted">
              The demo needs no sign-up. You start as a vegetarian in Bengaluru with a peanut
              allergy and a ₹500 budget. Deliveries are simulated and no payment is taken.
            </p>
          </div>
          <div className="relative grid place-items-center py-10 sm:py-14">
            <Leaf className="unroll absolute inset-y-0 -left-6 h-full w-[calc(100%+3rem)] sm:-left-16 sm:w-[calc(100%+8rem)] lg:w-[calc(100%+20rem)]" />
            <div className="relative w-full max-w-md">
              <ExampleChat />
            </div>
          </div>
        </section>

        <section id="how" className="scroll-mt-16 bg-pane py-16 sm:py-24">
          <div className={`${WRAP} grid gap-10`}>
            <h2 className={H2}>Three steps to food</h2>
            <ol className="grid gap-8 md:grid-cols-3 md:gap-10">
              {STEPS.map(({ title, text }, index) => (
                <li key={title} className="step-line relative grid content-start gap-2 pt-5">
                  <h3 className="text-title font-semibold">
                    {index + 1}. {title}
                  </h3>
                  <p className="text-muted">{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section className={`${WRAP} grid gap-20 py-16 sm:py-24`}>
          <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-2">
            <div className="grid gap-4">
              <h2 className={H2}>It won&apos;t serve what you can&apos;t eat</h2>
              <p className="max-w-[34rem] text-lg leading-7 text-muted">
                Tell Genie your diet and allergies once. Every dish is checked against them before
                it reaches your cart, and again before the order. No message can switch that off.
              </p>
            </div>
            <DietDemo />
          </div>

          <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-2">
            <div className="grid gap-4 lg:order-last">
              <h2 className={H2}>Only a clear yes orders food</h2>
              <p className="max-w-[34rem] text-lg leading-7 text-muted">
                AI can misunderstand you, so it doesn&apos;t get to decide this. A separate check
                reads your reply to the bill. If the order is above your budget or ₹2,000, you are
                asked a second time.
              </p>
            </div>
            <YesDemo />
          </div>
        </section>

        <section id="assistants" className="scroll-mt-16 bg-leaf py-16 text-white sm:py-24">
          <div className={`${WRAP} grid items-center gap-x-14 gap-y-10 lg:grid-cols-2`}>
            <div className="grid gap-4">
              <h2 className={H2}>Order from Claude Code too</h2>
              <p className="max-w-[34rem] text-lg leading-7 text-white/85">
                Twiggy is also an MCP server, so an AI assistant can search, fill your cart, order
                and track the delivery. It uses the same account, diet and allergy checks as the
                chat, and it can&apos;t order without making a bill first.
              </p>
              <p className="max-w-[34rem] text-white/85">
                Tested with Claude Code and MCP Inspector. Other assistants that support MCP over
                HTTP should work as well.
              </p>
            </div>
            <div className="grid min-w-0 gap-3">
              <CopyText
                label="Add Twiggy to Claude Code"
                text={claudeCommand(SITE, "YOUR_TOKEN")}
              />
              <p className="text-white/85">
                To get your token, open Genie, then <strong>Profile</strong>, then{" "}
                <strong>Connect an assistant</strong>.
              </p>
            </div>
          </div>
        </section>

        <section className={`${WRAP} grid gap-x-14 gap-y-8 py-16 sm:py-24 lg:grid-cols-2`}>
          <h2 className={H2}>We tested it on 40 sample requests. All 40 passed.</h2>
          <div className="grid content-start gap-4">
            <p className="text-lg leading-7 text-muted">
              They include dishes that aren&apos;t sold, allergies that rule out a whole cuisine,
              and an order for ten. None broke a diet, allergy, city or price limit. Ten were
              repeated in Hinglish, and those passed too.
            </p>
            <p className="text-muted">
              AI answers vary, so a later run may miss a few. Every conversation is public.{" "}
              <a href={`${REPO}#eval-results`} className="font-semibold text-primary underline">
                Read the results
              </a>
            </p>
          </div>
        </section>

        <section className={`${WRAP} pb-20`}>
          <div className="relative isolate grid justify-items-start gap-6 overflow-hidden rounded-[28px] rounded-bl-md bg-leaf px-6 py-12 text-white sm:px-12 sm:py-16">
            <Leaf className="absolute -top-1/2 left-[60%] -z-10 h-[200%] w-[70%]" />
            <h2 className={H2}>What do you feel like eating?</h2>
            <MainDoors onLeaf />
          </div>
        </section>
      </main>
      <footer className="border-t border-outline-variant">
        <div
          className={`${WRAP} flex flex-wrap items-center gap-x-6 gap-y-3 py-8 text-sm text-muted`}
        >
          <p className="mr-auto max-w-prose">
            Twiggy Genie is a contest project. Restaurants, orders and deliveries are simulated.
          </p>
          <a href={REPO} className="underline">
            Code on GitHub
          </a>
          <a href={`${REPO}#connect-an-mcp-client`} className="underline">
            MCP guide
          </a>
        </div>
      </footer>
    </>
  );
}
