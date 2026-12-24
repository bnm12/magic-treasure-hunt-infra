# Visual language

This is the approved look of Tryllespor, with the reasons behind it. It covers the main website, the management app, the app icons, and the README images. Read it before you change or propose anything visible.

The project owner approved this look on 2026-12-24, after more than ten rejected directions. Refine it. Start a new direction only when the owner asks for one.

Colours, sizes, and fonts live in [`website/src/style.css`](../../website/src/style.css). This document says what they are for.

## The idea

The site is **mahogany by candlelight**: dark polished wood, a wine-red glow, engraved gold, and runes that hardly show until a wand wakes them.

Four principles decide most questions:

1. **The child is the subject.** A scan ends with the child's own name in large gold handwriting. The name differs for every wand and costs the organisers nothing.
2. **The hunt supplies the content.** The site supplies the frame, the light, and the magic circle. Pictures, places, and stories come from each year's hunt.
3. **Magic waits in the background.** Visitors should notice it for themselves. One short moment, the scan, comes to the front.
4. **The site shows a mood and no place.** Darkness, glow, and drifting runes suit any theme and never need a new background.

## Hard limits

- **Use only what organisers already make.** A design works with the current `hunt.json` and one picture per spot. Extra artwork, new fields, and per-spot animations add work for volunteers.
- **Accept any picture.** Photos, drawings, and cut-outs in any shape and colour must look right. A design that needs a certain style, crop, or subject limits the organisers.
- **Derive everything from the wand on screen.** The site cannot tell whether a wand belongs to the same child, another child, or the same child on a new phone. Show nothing that depends on an earlier visit or scan, such as "welcome back", "new since last time", or help that stays hidden after the first use.
- **Keep the hunt outdoors.** Spots are found by walking around. The site shows what a wand has collected and must not become a second game that replaces the search.

## Colour and light

| Role | Variables |
| --- | --- |
| Dark wood behind everything | `--bg`, `--bg-deep` |
| Wine glow at the top of the page | `--bg-glow` |
| Walnut cards and panels | `--card-rgb`, `--bg-surface`, `--veil-rgb` |
| Gold for lines, icons, buttons, and titles | `--accent`, `--accent-bright`, `--gradient-gold` |
| The small moment when light hits metal | `--glint` |
| Collected, connected, or successful | `--enamel`, `--enamel-text`, `--collected` |
| Errors and erasing | `--danger` |

- Green means success and nothing else. It looks like enamel set in gold.
- Tint with `--veil-rgb` or `--accent-rgb`. Neutral white and grey overlays look cold against the wood.
- Replace browser defaults on form controls. Unstyled checkboxes turned blue-grey, and unstyled buttons fell back to Arial.
- Purple was the original colour and midnight blue was tried after it. The owner was not attached to the purple and did not like the blue. They liked walnut and wine equally, so the palette blends the two.

## Ornament

Ornament looks engraved in metal or wood. Flat boxes were the most frequent complaint, so panels need a frame and some depth.

- `.glass-card` adds the engraved corner frame. Use `.ornate-frame` when the frame needs its own element, such as over a picture.
- `.ornate-frame--grand` belongs to the child's nameplate only. The nameplate is the most ornate object on the site.
- `OrnateRule.vue` divides a title from its content.
- Buttons use `.counter`, which carries the double gold rule in `--double-rule`. Draw a danger button the same way in `--danger`.
- Corners stay close to square, at `--radius`. Pills, large rounded cards, and floating badges made earlier versions look like a generic mobile app.

## Magic circle and runes

- All rings, stars, and runes in a circle share one centre. Draw them in one SVG around 0,0. Offset circles were an early complaint.
- Runes sit on the ring and follow its curve. They spell a real word: "tryllespor" while waiting, then the child's name.
- Draw runes with `runePath` from [`website/src/utils/runes.ts`](../../website/src/utils/runes.ts), so they look the same on every phone. That alphabet avoids the forms of S, T, O, and Z that the far right uses. Keep it that way when you add letters.
- The circle returns faintly behind the name on the nameplate. The owner asked why an earlier circle appeared only once, so a circle that starts a moment should also have a place after it.

## The wand

The real wands are plain turned wood, small enough for a child's hand, with a glass capsule in the tip. The drawn wand matches them.

- Use `WAND_PATH` and `STAR_PATH` from [`wandShape.ts`](../../website/src/components/icons/wandShape.ts) for every wand.
- Show the whole wand, including the end of the handle. A handle that ran off the screen made it look like a staff.
- Make it easier to notice with light and movement. Making it bigger, carved, twisted, or caged also turned it into a staff.

## Motion

| Layer | What moves | Pace |
| --- | --- | --- |
| Background | Faint runes, a few embers, soft glow | A rune takes about a minute to drift past |
| Idle detail | The circle turns, one glint appears, light crosses the gold name | One glint at a time, seconds apart |
| Scan | Runes light up, leave the circle, and become the letters of the name | Under three seconds, then still |

- The scan is the only large animation. It plays whenever the wand contents differ from what is on screen, so every child in a queue gets it.
- Every animation must work with any name and any hunt. Use one animation driven by the content. A fixed set of spells, creatures, or Easter eggs is the same every year.
- Sparkle looks like embers, gold dust, or a glint on metal. Confetti, bursts, sparkle emoji, and symbols popping off badges looked cheap.
- Match rune landings to the letters they become. When a name is shorter or longer than the runes on the ring, let several runes merge into one letter or fade the rest in with the handwriting.
- With reduced motion on, show the finished state at once. The global rule in `style.css` stops CSS animations, but not ones started from JavaScript.

## Icons and app icon

- Draw icons in a 24-unit box as gold line art with round ends, a stroke of about 1.6, and `currentColor`. Add a small filled detail where it helps. Keep them in [`website/src/components/icons/`](../../website/src/components/icons/).
- The icons are one set. Redraw a borrowed or generic icon before you use it, and use no emoji in the interface.
- The favicon and the app icons show the same wooden wand. The larger ones add the rune circle.

## Words and clutter

- Say each thing once. If a picture, seal, or number already shows it, keep the text for screen readers with `visually-hidden`.
- Show instructions while they are useful. The explainer text shows when no wand is on screen and folds away when one is.
- Report a result in one place, close to where the visitor is looking. A toast may repeat it only where a phone keyboard can cover that place, as in Wand Workshop.
- Clear an old result when the next action starts. A success message for the previous wand can be mistaken for the current one.
- Lettering has three voices: `--script` for the child's name, `--heading` for titles, and `--sans` for everything else.

## Management app

The management app has the same materials and components. It is a work tool, so it has no scan reveal and puts speed and clear results first. Check the screens behind a scanned wand and a connected spot box as well as the opening pages. Old styling survived there because nobody had looked.

## What was tried and rejected

| Tried | Why it failed | Do this instead |
| --- | --- | --- |
| Storybook parchment and gilded cards | Flat and simple | Frames with depth, dark material, light from behind |
| Holographic foil, stardust, and starbursts | Tacky, too much, all in the foreground | One glint at a time on gold |
| Panels, pills, and glowing buttons | Looked like a poor mobile app | Engraved frames and near-square corners |
| Quiet scenery without circles or runes | Missed the magic circles and floating glyphs | Runes in the background and one strong circle |
| The same layout in several colour schemes | Not a real choice | Options that differ in structure, or one refined version |
| Neon version | The owner liked parts of it, but the wand was too faint and the animation too simple for deep magic or whimsy | One rich scan sequence |
| Little lights as collectibles | No place for organisers' pictures, and no reason for a child to collect them | Each spot shows the organisers' picture |
| A large carved wand | Looked like an ornamental staff | A plain, hand-sized wand |
| The circle as a menu of spots | Lost the feeling of going out to find hidden places | Show progress and leave the search outside |
| A forest to explore, with trolls and Easter eggs | The same place and animations every year, and too complicated | A mood that suits any hunt |
| A spell for each spot | The same spells every year, and organisers could not add animations | One animation driven by the content |
| Scenery or effects made from organisers' pictures | Limited which pictures work, or asked volunteers for more of them | Show the picture whole, in a frame |

The owner compared all of these with the existing site and preferred the existing site. The approved look is a refinement of it.

## Proposing a visual change

1. Work in the real website with real hunt data. Separate mockups drifted away from what the project can support.
2. Test the idea against [Hard limits](#hard-limits). Imagine next year's hunt with a different theme, 5 or 30 spots, and pictures nobody has seen yet.
3. Answer a complaint at its cause. "The wand is too subtle" was a request for presence, and adding size and decoration produced the staff.
4. View every changed screen at 390 px and 1280 px wide, with a short name, a very long name, and reduced motion.
5. Show the owner screenshots, plus a short video when something moves. Say what you tested with a simulated wand and what you tested with a real one.
