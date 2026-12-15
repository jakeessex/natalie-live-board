# tools

## build-choice.mjs: refresh Choice bookings

`choice.json` holds every Choice Live (CL) booking for the hub tiles. It is **not** lead data and never goes into `venues.json` or the inbox.

1. Dump the calendars with the Google Calendar connector (`list_events`, read only) into `tools/raw/cl-calendar.json` and `tools/raw/own-calendar.json` as `{ "events": [...] }` (summary, description, start, end, status). The CL calendar `a18b1c88...@group.calendar.google.com` is never written to.
2. `node tools/build-choice.mjs`
3. Commit `choice.json` with a message containing `Board v44` or `data:`.

Hand corrections (pending acceptances, favours, an exclude for own gigs that also sit on CL, a pay override such as Hartley cash) live in `tools/choice-extras.json`.
CL title format: `... @ VENUE (POSTCODE) Fee £250.00 (NPU|Pickup) Booking Type: Full`. NPU = Choice pays Jake direct. Pickup = venue pays cash on the night.
`tools/raw/` is git-ignored.
