#!/usr/bin/env node
/**
 * Rebuild choice.json (Choice Live bookings, kept apart from the lead pipeline) from raw calendar dumps.
 *
 *   node tools/build-choice.mjs [raw/cl-calendar.json] [raw/own-calendar.json]
 *
 * Raw dumps are the event lists from the JAKE ESSEX GIGS @ CL calendar (read only, never written to) and
 * the jakeessexenquiries calendar (used only to fill gaps the CL calendar is missing). Dump them with the
 * Google Calendar connector (list_events) into tools/raw/*.json (git-ignored).
 * Hand-kept extras (favours, pending acceptances, gap fills) live in tools/choice-extras.json.
 * CL title format: "... @ VENUE  (POSTCODE) Fee £250.00 (NPU|Pickup) Booking Type: Full|Provisional"
 *   NPU    = Choice pays Jake directly.   Pickup = venue pays Jake cash on the night.
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
const ROOT = path.resolve(import.meta.dirname, "..");
const clPath = process.argv[2] || path.join(ROOT, "tools/raw/cl-calendar.json");
const ownPath = process.argv[3] || path.join(ROOT, "tools/raw/own-calendar.json");
const extras = JSON.parse(await readFile(path.join(ROOT, "tools/choice-extras.json"), "utf8"));
const cl = JSON.parse(await readFile(clPath, "utf8"));
let own = { events: [] };
try { own = JSON.parse(await readFile(ownPath, "utf8")); } catch {}

const ymd = (t) => String((t && (t.dateTime || t.date)) || "").slice(0, 10);
const hm = (t) => (t && t.dateTime ? t.dateTime.slice(11, 16) : "");
const title = (s) => String(s || "").replace(/\s+/g, " ").trim();
const norm = (s) => String(s || "").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").replace(/\b(the|club|social|and|cons|conservative|services|service)\b/g, "").replace(/\s+/g, " ").trim();
function prettyVenue(v) {
  let t = String(v || "").trim();
  if (t === t.toUpperCase()) t = t.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase()).replace(/\b(Wmc|Rbl|Uss)\b/g, (m) => m.toUpperCase());
  return t.replace(/\s*\(C\d+\)$/, "");
}
const gigs = [];
const seen = new Set();
const keyOf = (g) => g.date; // one night, one gig: the CL calendar wins, the mirror only fills gaps
function add(g) { const k = keyOf(g); if (seen.has(k)) return false; seen.add(k); gigs.push(g); return true; }

for (const e of cl.events) {
  if (e.status === "cancelled") continue;
  const s = title(e.summary);
  const m = s.match(/@\s*(.+?)\s*\(([^)]*)\)\s*Fee\s*£\s*([\d,.]+)\s*\((NPU|Pickup)\)\s*Booking Type:\s*(\w+)/i);
  if (!m) continue;
  const venue = m[1].trim();
  const fee = Math.round(Number(m[3].replace(/,/g, "")));
  if (!venue || /ARTIST HAS OWN BOOKING|^<TBA>$/i.test(venue)) continue;
  if (!fee || /^provisional$/i.test(m[5])) continue;
  const start = (e.description || s).match(/Start\s+(\d{2}:\d{2})/);
  const finish = (e.description || s).match(/Finish\s+(\d{2}:\d{2})/);
  add({
    date: ymd(e.start), venue, postcode: m[2].trim(), fee, npu: /npu/i.test(m[4]),
    start: start ? start[1] : hm(e.start), finish: finish ? finish[1] : hm(e.end),
    source: "cl-calendar"
  });
}
// Gap fill: "[CL]" mirrors on the enquiries calendar that the CL calendar does not hold.
for (const e of own.events) {
  if (e.status === "cancelled") continue;
  const s = title(e.summary);
  if (/PENDING/i.test(s)) continue;
  const m = s.match(/^\[CL\]\s*Jake Essex\s*@\s*(.+?)\s*£\s*([\d,.]+)\s*(CASH|NPU)/i);
  if (!m) continue;
  const date = ymd(e.start);
  const venue = m[1].trim();
  const probe = { date, venue };
  if (seen.has(keyOf(probe))) continue;
  add({ date, venue, postcode: "", fee: Math.round(Number(m[2].replace(/,/g, ""))), npu: /npu/i.test(m[3]), start: hm(e.start), finish: hm(e.end), source: "enquiries-mirror" });
}
for (const g of extras.gigs || []) add({ source: "extras", ...g });
// Hand corrections: exclude (own booking also shown on the own side) and override (e.g. who pays).
const skip = new Set((extras.exclude || []).map((x) => x.date));
for (let i = gigs.length - 1; i >= 0; i--) if (skip.has(gigs[i].date)) gigs.splice(i, 1);
for (const o of extras.overrides || []) { const g = gigs.find((x) => x.date === o.date); if (g) Object.assign(g, o.set, { note: o.note || g.note }); }
for (const g of gigs) g.venue = prettyVenue(g.venue);
gigs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.venue.localeCompare(b.venue)));
const out = {
  updatedAt: new Date().toISOString(),
  source: "JAKE ESSEX GIGS @ CL (read only) + enquiries mirror gap fills + tools/choice-extras.json",
  note: "Choice Live bookings. Not leads. Never part of the lead pipeline.",
  gigs,
  pending: (extras.pending || []).slice().sort((a, b) => (a.date < b.date ? -1 : 1)),
  favours: extras.favours || []
};
await writeFile(path.join(ROOT, "choice.json"), JSON.stringify(out, null, 1) + "\n");
const fut = gigs.filter((g) => g.date >= new Date().toISOString().slice(0, 10));
console.log("choice.json: " + gigs.length + " gigs, " + fut.length + " from today, £" + fut.reduce((a, g) => a + g.fee, 0) + ", NPU £" + fut.filter((g) => g.npu).reduce((a, g) => a + g.fee, 0));
