---
status: accepted
---

# Wand NFC contract

The v1.0 wand contract uses `x-hunt:<YYYY>` hunt records with an 8-byte spot mask and an `x-hunt:meta` metadata record. Record 1 remains user-controlled, and physical record order is non-semantic. This strict, compact contract keeps multi-year data durable within the NTAG216 glass-ampoule capacity target while avoiding a migration format before production data exists.

Both owned records are NFC Forum external type records. They were originally MIME records, but `x-hunt:<YYYY>` and the original `x-hunt-meta` have no slash and are not valid MIME types. Chromium began discarding such types in June 2026, which made browser writes fail. No live wands existed, so the format changed without a migration, and MIME records with the old names are treated as opaque.

