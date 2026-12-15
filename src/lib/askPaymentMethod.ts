"use client";

import {
  GST_RATE_PCT,
  gstOn,
  upiFeeOn,
  type PaymentMethodChoice,
} from "@/lib/transactionCharges";

const svg = (paths: string, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const UPI_ICON = svg('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M11 18h2"/><path d="m10 8 4 3-4 3"/>');
const CARD_ICON = svg('<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20M6 15h4"/>');
const LOCK_ICON = svg('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>', 16);
const SHIELD_ICON = svg('<path d="M12 3 4 6v6c0 4.5 3.4 8.2 8 9 4.6-.8 8-4.5 8-9V6l-8-3Z"/><path d="m9 12 2 2 4-4"/>', 16);

/**
 * Asks the parent how they'll pay BEFORE the Razorpay order is created —
 * UPI adds a transaction charge, so the order amount depends on the answer.
 * Resolves with the choice, or `null` if they cancel.
 *
 * The method list shows NO prices. Only the total is shown, with a "Details"
 * button that expands the amount / GST / transaction-charge breakdown.
 * `baseAmount` is the price being paid by card/UPI (after any wallet part); an
 * international card surcharge, if it applies, is added by the server and shown
 * in the payment window.
 *
 * Plain DOM (no React tree) so every checkout hook can `await` it with one line.
 * Every string below is static or a formatted number — nothing user-typed is
 * ever put into `innerHTML`.
 */
export function askPaymentMethod(options: {
  baseAmount: number;
}): Promise<PaymentMethodChoice | null> {
  return new Promise((resolve) => {
    if (typeof document === "undefined") {
      resolve("OTHER");
      return;
    }

    const base = Math.max(0, Math.round(options.baseAmount * 100) / 100);
    const gst = gstOn(base);
    const beforeFee = Math.round((base + gst) * 100) / 100;
    const upiFee = upiFeeOn(beforeFee);
    const inr = (n: number) =>
      `₹${n.toLocaleString("en-IN", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

    let method: PaymentMethodChoice = "OTHER";
    let expanded = false;

    const previouslyFocused = document.activeElement as HTMLElement | null;

    const overlay = document.createElement("div");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Choose payment method");
    overlay.style.cssText =
      "position:fixed;inset:0;z-index:2147483000;background:rgba(20,12,40,.55);display:flex;align-items:center;justify-content:center;padding:16px;font-family:inherit;";

    const card = document.createElement("div");
    card.style.cssText =
      "background:#fff;color:#1b1630;border-radius:20px;max-width:400px;width:100%;max-height:calc(100vh - 32px);overflow:auto;box-shadow:0 20px 60px rgba(30,10,70,.35);";
    overlay.appendChild(card);

    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close(null);
    }

    function close(value: PaymentMethodChoice | null) {
      document.removeEventListener("keydown", onKey);
      overlay.remove();
      previouslyFocused?.focus?.();
      resolve(value);
    }

    function render() {
      const fee = method === "UPI" ? upiFee : 0;
      const total = Math.round((beforeFee + fee) * 100) / 100;

      const row = (label: string, value: string, opts = "") =>
        `<div style="display:flex;justify-content:space-between;gap:12px;${opts}"><span>${label}</span><span>${value}</span></div>`;

      const option = (value: PaymentMethodChoice, icon: string, title: string, hint: string) => {
        const active = method === value;
        return `<label style="display:flex;align-items:center;gap:12px;padding:13px 14px;border:1.5px solid ${
          active ? "#9347FF" : "#e7e3f0"
        };background:${active ? "#f8f3ff" : "#fff"};border-radius:14px;cursor:pointer;">
          <input type="radio" name="pm" value="${value}" ${active ? "checked" : ""} style="position:absolute;opacity:0;pointer-events:none;" />
          <span style="display:grid;place-items:center;width:42px;height:42px;border-radius:12px;flex-shrink:0;background:${active ? "#9347FF" : "#f1eef8"};color:${active ? "#fff" : "#6b6485"};">${icon}</span>
          <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:1px;">
            <strong style="font-size:15px;font-weight:600;">${title}</strong>
            <span style="font-size:12px;color:#6b6485;line-height:1.35;">${hint}</span>
          </span>
          <span aria-hidden="true" style="width:20px;height:20px;border-radius:50%;flex-shrink:0;border:2px solid ${active ? "#9347FF" : "#cfc9df"};display:grid;place-items:center;">
            ${active ? `<span style="width:10px;height:10px;border-radius:50%;background:#9347FF;"></span>` : ""}
          </span>
        </label>`;
      };

      card.innerHTML = `
        <div style="padding:20px 20px 0;">
          <h3 style="margin:0;font-size:18px;font-weight:700;">Choose payment method</h3>
          <p style="margin:6px 0 0;display:flex;align-items:center;gap:6px;font-size:12px;color:#2f7d4f;font-weight:600;">
            ${LOCK_ICON}<span>Secure checkout · Powered by Razorpay</span>
          </p>
        </div>
        <div role="radiogroup" aria-label="Payment method" style="display:grid;gap:10px;padding:16px 20px 0;">
          ${option("UPI", UPI_ICON, "UPI", "Google Pay, PhonePe, Paytm and other UPI apps")}
          ${option("OTHER", CARD_ICON, "Card, netbanking &amp; more", "Credit or debit card, netbanking, wallets")}
        </div>
        <div style="margin:16px 20px 0;padding:14px;border-radius:14px;background:#faf9fe;border:1px solid #eeeaf7;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;">
            <div style="display:flex;flex-direction:column;">
              <span style="font-size:12px;color:#6b6485;">Total payable</span>
              <strong style="font-size:22px;font-weight:700;line-height:1.2;">${inr(total)}</strong>
            </div>
            <button type="button" data-toggle aria-expanded="${expanded}" style="border:1px solid #d9cff2;background:#fff;color:#7a2fe0;font-size:12px;font-weight:600;padding:6px 12px;border-radius:999px;cursor:pointer;">
              ${expanded ? "Hide details ▲" : "Details ▼"}
            </button>
          </div>
          ${
            expanded
              ? `<div style="margin-top:12px;padding-top:12px;border-top:1px dashed #d9d3ea;font-size:13px;color:#4b4575;display:grid;gap:6px;">
                  ${row("Amount", inr(base))}
                  ${row(`GST (${GST_RATE_PCT}%)`, inr(gst))}
                  ${fee > 0 ? row("UPI transaction charge", inr(fee)) : ""}
                  ${row("Total", inr(total), "border-top:1px solid #e7e3f0;padding-top:8px;font-weight:700;color:#1b1630;")}
                </div>`
              : ""
          }
        </div>
        <p style="margin:10px 20px 0;font-size:11px;color:#8a84a3;line-height:1.4;">An international card fee, if it applies to your card, is added in the next window.</p>
        <div style="display:flex;gap:10px;padding:16px 20px 0;">
          <button type="button" data-cancel style="flex:1;padding:12px;border-radius:999px;border:1px solid #ddd6ee;background:#fff;color:#4b4575;font-weight:600;font-size:14px;cursor:pointer;">Cancel</button>
          <button type="button" data-continue style="flex:2;display:flex;align-items:center;justify-content:center;gap:8px;padding:12px;border-radius:999px;border:0;background:#9347FF;color:#fff;font-weight:700;font-size:14px;cursor:pointer;">${LOCK_ICON}<span>Pay ${inr(total)}</span></button>
        </div>
        <p style="margin:0;padding:14px 20px 18px;display:flex;align-items:flex-start;gap:6px;font-size:11px;color:#8a84a3;line-height:1.4;">
          <span style="flex-shrink:0;color:#2f7d4f;">${SHIELD_ICON}</span>
          <span>Your payment is encrypted and processed by Razorpay. Learniee never sees or stores your card or UPI details.</span>
        </p>`;

      card.querySelectorAll<HTMLInputElement>('input[name="pm"]').forEach((input) => {
        input.addEventListener("change", () => {
          method = input.value === "UPI" ? "UPI" : "OTHER";
          render();
          // Re-rendering drops focus; put it back so arrow keys keep working.
          card.querySelector<HTMLInputElement>('input[name="pm"]:checked')?.focus();
        });
      });
      card.querySelector("[data-toggle]")?.addEventListener("click", () => {
        expanded = !expanded;
        render();
        card.querySelector<HTMLButtonElement>("[data-toggle]")?.focus();
      });
      card.querySelector("[data-cancel]")?.addEventListener("click", () => close(null));
      card.querySelector("[data-continue]")?.addEventListener("click", () => close(method));
    }

    overlay.addEventListener("click", (event) => {
      if (event.target === overlay) close(null);
    });

    render();
    document.body.appendChild(overlay);
    document.addEventListener("keydown", onKey);
    card.querySelector<HTMLButtonElement>("[data-continue]")?.focus();
  });
}
