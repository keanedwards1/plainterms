"use client";

import Link from "next/link";
import { useId, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";

const NASCLA = "https://www.nascla.org/state-licensing-information";
const STORE_KEY = "pt.contractorChecklist";
const CHANGE_EVENT = "pt-contractor-checklist";

type Check = { id: string; title: string; summary: string; how: ReactNode[]; flags: string[] };

const external = (href: string, text: string) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-(--pt-ink) underline underline-offset-2">
    {text}
  </a>
);

const CHECKS: Check[] = [
  {
    id: "license",
    title: "The license is active",
    summary: "Look the contractor up on your state's licensing board and make sure the license matches the job.",
    how: [
      "Ask for their license number and the exact business name.",
      <>Find your state&apos;s board on {external(NASCLA, "NASCLA's list of state licensing agencies")} and use its license lookup.</>,
      "Check the license is active, the name matches your estimate or contract, and it covers this kind of work.",
      "Some states license only certain trades, and some leave licensing to cities or counties, so check with your city or county too.",
    ],
    flags: ["They won't give you a license number.", "The name on the license doesn't match the contract.", "The license is expired, suspended or has complaints against it."],
  },
  {
    id: "insurance",
    title: "They carry liability insurance",
    summary: "Liability insurance pays if they damage your home or someone gets hurt because of their work.",
    how: [
      "Ask for a certificate of insurance sent straight from their insurance agent, not a photo or an old copy.",
      "Check the business name matches and the policy dates cover your whole job.",
      "Call the agent listed on the certificate to confirm the policy is active.",
    ],
    flags: ["They send a certificate themselves, or one that's out of date.", "They say they're insured but can't show it."],
  },
  {
    id: "workers-comp",
    title: "Workers are covered",
    summary: "If they have employees, workers' compensation covers injuries on the job, so they don't become your problem.",
    how: [
      "Ask whether they have employees or use subcontractors.",
      "If they do, ask for proof of workers' compensation coverage, sent by their agent like the liability certificate.",
      "If they say they don't need it, ask why, and how an injury on your property would be covered.",
    ],
    flags: ["A crew shows up but there's no workers' compensation coverage."],
  },
  {
    id: "bond",
    title: "Check for a bond",
    summary: "Some states require contractors to carry a bond, which can pay claims if the work isn't done as the law requires.",
    how: [
      "Look for bond details on the license lookup, or ask the contractor for the bond number and company.",
      "A bond is usually a small, fixed amount, so it isn't a substitute for insurance or a good contract.",
    ],
    flags: ["Your state requires a bond and the license record doesn't show one."],
  },
  {
    id: "references",
    title: "Past customers are happy",
    summary: "A few recent customers with similar jobs will tell you more than any ad.",
    how: [
      "Ask for two or three recent customers with jobs like yours, and call them.",
      "Ask whether the job finished on time and on budget, and how problems were handled.",
      "Read reviews, and check the business has a real address and phone number.",
    ],
    flags: ["No references, or only ones you can't reach.", "They came to your door unasked, often after a storm."],
  },
  {
    id: "contract",
    title: "Everything is in writing",
    summary: "A written contract protects both of you. If it isn't written down, it's hard to enforce.",
    how: [
      "Make sure it lists the work, materials, total price, payment schedule, and start and finish dates.",
      "It should say who gets the permits, how changes are agreed and priced, the warranty and the cleanup.",
      <>
        Not sure about the wording? <Link href="/new" className="font-medium text-(--pt-ink) underline underline-offset-2">Review the contract</Link> before you sign.
      </>,
    ],
    flags: ["They want to start on a handshake.", "The contract has blanks, or says “to be decided” for price or dates."],
  },
  {
    id: "deposit",
    title: "The deposit is small",
    summary: "Pay as the work gets done, not before. Many states cap how much a home-improvement contractor can ask up front.",
    how: [
      "Ask your state's licensing board or consumer protection office whether deposits are capped. In California, for example, it's 10% of the price or $1,000, whichever is less.",
      "Tie each payment to finished work, and keep a good share back until the job is complete.",
      "Pay by check or card, not cash, and get a receipt for every payment.",
    ],
    flags: ["A large payment before any work starts.", "Cash only, or pressure to decide today."],
  },
  {
    id: "permits",
    title: "Permits are pulled",
    summary: "Most structural, electrical, plumbing and roofing work needs a permit and an inspection.",
    how: [
      "Ask who will get the permits. It's usually the contractor.",
      "Check with your city or county building department that the permit has been issued before work starts.",
    ],
    flags: ["They suggest skipping the permit to save time or money.", "They ask you to pull the permit in your name."],
  },
  {
    id: "lien-waivers",
    title: "You get lien waivers",
    summary: "A lien waiver confirms someone has been paid, so they can't put a lien on your home for that money.",
    how: [
      "Each time you pay, ask for a lien waiver from the contractor, and from big subcontractors and suppliers.",
      "Some states set the exact wording of these forms by law, so use your state's own form.",
      "At the end, inspect the work, list anything left to fix, and sign off only when it's done.",
    ],
    flags: ["They won't provide waivers.", "A supplier contacts you about an unpaid bill."],
  },
];

const RESOURCES = [
  { href: "/templates/contractor-info-request", title: "Ask for their paperwork", line: "A letter asking for the license number, insurance and workers' compensation proof." },
  { href: "/new", title: "Review the contract", line: "The risky clauses and the changes to ask for, before you sign." },
  { href: "/templates/change-order", title: "Change order", line: "Agree changes to the work and price in writing as the job goes." },
  { href: "/templates/completion-sign-off", title: "Final payment and sign-off", line: "Close out the job when everything is finished." },
];

/* Ticks are kept in this browser only. Read through useSyncExternalStore so the server render (nothing ticked) matches. */
function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}
function readRaw() {
  try {
    return window.localStorage.getItem(STORE_KEY) ?? "";
  } catch {
    return "";
  }
}
function save(done: Set<string>) {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify([...done]));
  } catch {
    // Storage can be blocked; the ticks just won't be remembered.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}
function parse(raw: string): Set<string> {
  try {
    const list = JSON.parse(raw || "[]");
    return new Set(Array.isArray(list) ? list.filter((id) => typeof id === "string" && CHECKS.some((c) => c.id === id)) : []);
  } catch {
    return new Set();
  }
}

export default function ContractorChecklist() {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  const done = useMemo(() => parse(raw), [raw]);
  const [open, setOpen] = useState<string | null>(CHECKS[0].id);
  const baseId = useId();

  const toggle = (id: string) => {
    const next = new Set(done);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    save(next);
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex min-w-48 flex-1 items-center gap-3">
          <span className="h-2 flex-1 overflow-hidden rounded-full bg-(--pt-line)" aria-hidden="true">
            <span className="block h-full rounded-full bg-(--pt-good) transition-[width] duration-300" style={{ width: `${(done.size / CHECKS.length) * 100}%` }} />
          </span>
          <span className="text-sm font-medium" aria-live="polite">
            {done.size === CHECKS.length ? "All checked" : `${done.size} of ${CHECKS.length} checked`}
          </span>
        </div>
        {done.size > 0 ? (
          <button type="button" className="text-sm text-(--pt-muted) underline underline-offset-2" onClick={() => save(new Set())}>
            Start over
          </button>
        ) : null}
      </div>

      <ol className="grid gap-3">
        {CHECKS.map((check, i) => {
          const isDone = done.has(check.id);
          const isOpen = open === check.id;
          const panelId = `${baseId}-${check.id}`;
          return (
            <li key={check.id} className="pt-panel p-4 sm:p-5" data-done={isDone || undefined}>
              <div className="flex items-start gap-3.5">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isDone}
                  aria-label={`${check.title}: ${isDone ? "checked" : "not checked"}`}
                  onClick={() => toggle(check.id)}
                  className={`mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border-[1.5px] text-sm font-semibold transition-colors ${
                    isDone ? "border-(--pt-good) bg-(--pt-good) text-white" : "border-(--pt-line-strong) bg-(--pt-leaf)/50 text-(--pt-ink) hover:border-(--pt-ink)"
                  }`}
                >
                  {isDone ? (
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  ) : (
                    i + 1
                  )}
                </button>
                <div className="min-w-0 flex-1">
                  <h2 className={`text-lg ${isDone ? "text-(--pt-muted) line-through decoration-1" : ""}`}>{check.title}</h2>
                  <p className="mt-1 text-[0.9375rem] text-(--pt-muted)">{check.summary}</p>
                  <button
                    type="button"
                    className="mt-2 inline-flex items-center gap-1 text-sm font-medium underline underline-offset-2"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpen(isOpen ? null : check.id)}
                  >
                    {isOpen ? "Hide how to check" : "How to check"}
                  </button>
                  {isOpen ? (
                    <div id={panelId} className="mt-3 grid gap-4 md:grid-cols-[3fr_2fr]">
                      <ul className="grid list-disc gap-1.5 pl-5 text-[0.9375rem]">
                        {check.how.map((step, k) => (
                          <li key={k}>{step}</li>
                        ))}
                      </ul>
                      <div className="rounded-(--pt-radius-pop) bg-(--pt-bad-bg) p-3.5">
                        <p className="text-sm font-semibold text-(--pt-bad)">Red flags</p>
                        <ul className="mt-1.5 grid list-disc gap-1 pl-5 text-sm">
                          {check.flags.map((flag) => (
                            <li key={flag}>{flag}</li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <p className="mt-4 text-sm text-(--pt-muted)">General guidance, not legal advice. Rules for licenses, deposits and lien waivers vary by state.</p>

      <h2 className="mb-4 mt-12 text-2xl">Helpful for this job</h2>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {RESOURCES.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="pt-panel flex h-full flex-col gap-1 p-4 transition-[transform,box-shadow] hover:-translate-y-0.5 hover:shadow-[0_12px_32px_-14px_rgb(21_50_44/0.28)]">
              <span className="font-semibold">{r.title}</span>
              <span className="text-sm text-(--pt-muted)">{r.line}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
