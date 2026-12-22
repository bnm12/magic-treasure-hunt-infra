# Tryllestavsprojekt glossary

Use these terms across the website, firmware, operations, and documentation.

## Experience

**Wand.** The personal physical object a child carries through one or more hunts. Avoid "tag" or "token".

**Magic spot.** A physical hunt location where a child taps a wand to collect that location. Avoid "checkpoint" or "beacon".

**Spot box.** The enclosure and electronics installed at a magic spot. Avoid "station" or "kiosk".

**Hunt year.** One independently addressable edition of the treasure hunt. Avoid "season" or "campaign".

**Hunt assets.** The static content that describes a hunt, including its title, description, spots, hints, collected messages, and images. Avoid "hunt database" or "backend content".

**Hunt catalog.** The module that discovers, validates, and indexes hunt assets. Avoid "hunt database" or "asset loader".

**Organiser.** A person who prepares hunt content, configures spot boxes, initialises wands, and helps participants at an event. Avoid "operator" or "administrator".

## Wand data

**Record 1.** The first logical NDEF record on a wand. It belongs to the wand holder and stays separate from hunt progress. Avoid "user record" or "first hunt record".

**Hunt record.** A wand record holding the spots collected in one hunt year. Avoid "ledger row" or "event record".

**Wand metadata.** The owner name and creation year stored on a wand. It is a write gate, not proof of identity. Avoid "authentication", "security token", or "identity proof".

**Initialised wand.** A wand prepared with Record 1 and valid wand metadata so spot boxes accept it. Avoid "official identity" or "trusted wand".

**Open tinkering.** The intentional ability to reprogram and experiment with a wand manually. Avoid "locked device" or "trusted device".
