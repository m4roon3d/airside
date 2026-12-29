import { EU_EEA_CH } from './airports.js';
import { isEuCarrier, isIndianCarrier, isUkCarrier } from './airlines.js';
import { fmtDur } from './geo.js';

/*
 * Passenger-rights rules, simplified. These are summaries to help draft a claim,
 * not legal advice; the airline's contract of carriage and the regulator decide.
 *  - DGCA India: CAR Section 3, Series M, Part IV (facilities for passengers).
 *  - EU261 (Regulation (EC) No 261/2004, with the Sturgeon ruling for delays).
 *  - UK261 (the retained UK version after Brexit).
 *  - US DOT: no federal delay compensation; refund rule for significant changes (2024 final rule).
 */
export const RULE_SOURCES = {
  DGCA: 'DGCA Civil Aviation Requirement, Section 3, Series M, Part IV',
  EU261: 'EU Regulation (EC) No 261/2004',
  UK261: 'UK Regulation 261 (UK261)',
  USDOT: 'US DOT refund rule (14 CFR Part 260)',
};

export function jurisdictions(f) {
  const dep = f.dep?.country, arr = f.arr?.country, al = f.airlineIata;
  return {
    DGCA: dep === 'IN' || (isIndianCarrier(al) && arr === 'IN'),
    EU261: EU_EEA_CH.has(dep) || (EU_EEA_CH.has(arr) && isEuCarrier(al)),
    UK261: dep === 'GB' || (arr === 'GB' && (isUkCarrier(al) || isEuCarrier(al))),
    USDOT: dep === 'US' || arr === 'US',
  };
}

function euBand(km) { return km <= 1500 ? 0 : km <= 3500 ? 1 : 2; }

/**
 * f: { flightLabel, airlineName, airlineIata, date, dep:{iata,city,country}, arr:{...},
 *      distanceKm, blockMin, depDelayMin, arrDelayMin, status }
 */
export function assess(f) {
  const j = jurisdictions(f);
  const items = [];
  const depDelay = Math.max(0, f.depDelayMin || 0);
  const arrDelay = Math.max(0, f.arrDelayMin ?? depDelay);
  const cancelled = /cancel/i.test(f.status || '');
  const intl = f.dep?.country !== f.arr?.country;

  if (j.DGCA) {
    const block = f.blockMin || 0;
    const mealAt = block <= 150 ? 120 : block <= 300 ? 180 : 240;
    const band = block <= 150 ? 'up to 2.5 hours' : block <= 300 ? '2.5 to 5 hours' : 'over 5 hours';
    if (cancelled) {
      items.push({ ok: true, law: 'DGCA', title: 'Refund or another flight', text: 'You can choose a full refund or an alternate flight.' });
      items.push({ ok: null, law: 'DGCA', title: 'Cash compensation', text: 'If you were told less than 2 weeks ahead and no suitable alternate was offered: ₹5,000 (block time up to 1h), ₹7,500 (1–2h) or ₹10,000 (over 2h), capped at the one-way fare.' });
    } else {
      items.push({ ok: depDelay >= mealAt, law: 'DGCA', title: 'Meals and refreshments', text: `Owed at a delay of ${mealAt / 60}h or more on a flight of ${band}.${depDelay < mealAt ? ' Not reached.' : ''}` });
      items.push({ ok: depDelay > 360, law: 'DGCA', title: 'Refund or another flight', text: `Starts at a delay of more than 6h: an alternate flight within 6h of the original time, or a full refund.${depDelay > 360 ? '' : ' Not reached.'}` });
      items.push({ ok: depDelay > 1440, law: 'DGCA', title: 'Hotel', text: `For a delay over 24h (or over 6h when the flight was due between 8 PM and 3 AM), with transfers.${depDelay > 1440 ? '' : ' Not reached.'}` });
      items.push({ ok: false, law: 'DGCA', title: 'Cash compensation', text: 'DGCA has no cash payout for delays, only for cancellations at short notice and denied boarding.', muted: true });
    }
  }

  const km = f.distanceKm || 0;
  if (j.EU261 || j.UK261) {
    const band = euBand(km);
    const eur = [250, 400, 600][band], gbp = [220, 350, 520][band];
    const half = band === 2 && arrDelay >= 180 && arrDelay < 240;
    const law = j.EU261 ? 'EU261' : 'UK261';
    const amt = j.EU261 ? `€${eur}` : `£${gbp}`;
    const halfAmt = j.EU261 ? `€${eur / 2}` : `£${gbp / 2}`;
    if (cancelled) {
      items.push({ ok: true, law, title: 'Refund, rerouting and possibly compensation', text: `A refund or rerouting is always owed. ${amt} is due if you were told under 14 days before, unless the cause was extraordinary.` });
    } else {
      items.push({ ok: arrDelay >= 180, law, title: `Compensation ${amt}`, text: arrDelay >= 180 ? `Arrival delay of ${fmtDur(arrDelay)} on a ${Math.round(km).toLocaleString('en-IN')} km flight.${half ? ` The airline may cut this to ${halfAmt} because the delay is under 4h.` : ''} Not owed if the cause was extraordinary, such as weather or air traffic control.` : `Owed at 3h+ arrival delay. Arrival delay so far: ${fmtDur(arrDelay)}.` });
      items.push({ ok: depDelay >= (band === 0 ? 120 : band === 1 ? 180 : 240), law, title: 'Care at the airport', text: 'Meals, drinks and two calls or emails, and a hotel if you must stay overnight.' });
      items.push({ ok: depDelay >= 300, law, title: 'Refund', text: 'If the delay reaches 5h you can drop the trip and get a refund.' });
    }
  }

  if (j.USDOT) {
    const sig = intl ? 360 : 180;
    items.push({ ok: cancelled || Math.max(depDelay, arrDelay) >= sig, law: 'USDOT', title: 'Refund if you decline to travel', text: `A change of ${sig / 60}h or more (${intl ? 'international' : 'domestic'}) or a cancellation lets you take a cash refund instead. US rules have no delay compensation; check the airline's own customer service plan for meals and hotels.` });
  }

  const applies = Object.entries(j).filter(([, v]) => v).map(([k]) => k);
  const strongest = items.filter((i) => i.ok && !i.muted);
  return { j, applies, items, strongest, depDelay, arrDelay, cancelled };
}

// Offline draft used when there is no Gemini key (and as the prompt's backbone when there is).
export function draftEmail(f, a, opts = {}) {
  const name = opts.name || '[Your name]';
  const pnr = opts.pnr || '[your PNR]';
  const delayTxt = a.cancelled ? 'was cancelled' : `was delayed by ${fmtDur(a.depDelay || a.arrDelay)}`;
  const lawName = a.applies.length ? RULE_SOURCES[a.applies[0]] : null;
  const asks = [];
  for (const it of a.strongest) {
    if (/Compensation/.test(it.title)) asks.push(`pay the compensation of ${it.title.replace('Compensation ', '')} owed under ${RULE_SOURCES[it.law]}`);
    else if (/Meals/.test(it.title)) asks.push('reimburse the food and drink I had to buy during the delay (receipts attached)');
    else if (/Refund or another/.test(it.title)) asks.push('confirm my choice of a full refund or a seat on the next available flight');
    else if (/Hotel/.test(it.title)) asks.push('cover the hotel and transfers I needed because of the delay');
    else if (/Refund if/.test(it.title)) asks.push('refund the unused fare in cash to my original payment method');
    else if (/Care/.test(it.title)) asks.push('reimburse the meals and expenses I had at the airport (receipts attached)');
  }
  if (!asks.length) asks.push('explain the reason for the delay and confirm any support or goodwill you can offer');
  const subject = `${f.flightLabel} on ${f.dateText}: ${a.cancelled ? 'cancellation' : `delay of ${fmtDur(a.depDelay || a.arrDelay)}`}, request for ${a.strongest.some((x) => /Compensation/.test(x.title)) ? 'compensation' : 'support'}`;
  const body = `Dear ${f.airlineName || 'Airline'} Customer Care,

I was booked on ${f.flightLabel} from ${f.dep.city} (${f.dep.iata}) to ${f.arr.city} (${f.arr.iata}) on ${f.dateText}, PNR ${pnr}. The flight was scheduled to depart at ${f.schedDepText} and ${delayTxt}${!a.cancelled && f.actDepText ? `, departing at ${f.actDepText}` : ''}.
${lawName ? `\nUnder ${lawName}, I believe the following applies to this flight:\n${a.strongest.map((x) => `- ${x.title}: ${x.text.replace(/ Not reached\./, '')}`).join('\n') || '- Support during the delay.'}\n` : ''}
Please ${asks.join(', and ')}.

I'd be grateful for a reply within 30 days. If this isn't resolved, I may take it to ${a.j.DGCA ? 'the AirSewa portal' : a.j.UK261 ? 'the CAA or an approved ADR scheme' : a.j.EU261 ? 'the national enforcement body' : a.j.USDOT ? 'the US Department of Transportation' : 'the relevant regulator'}.

Regards,
${name}`;
  return { subject, body };
}
