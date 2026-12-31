# New Year 2027

Shows only on December 31, 2026 and January 1, 2027, by the clock on each person's phone. No database changes.

- `NewYearMidnight` (in `__root.tsx`): 10 down to 1 over any page, then 2027 for ten seconds.
- `NewYearSky` (in `__root.tsx`): faint fireworks behind the page. Not in chats, lives or calls. "Turn off fireworks" on the card turns these off too.
- `NewYearCard` (on the feed): the countdown, then Happy New Year, and the "My 2026" picture. The numbers are read with the person's own account and drawn on their phone.

To take the code out:

- Delete `src/components/NewYear.tsx`, `src/lib/new-year.ts`, `src/lib/recap.ts`, `src/lib/fireworks.ts`, `src/new-year.css`, `src/test/new-year.test.tsx` and this file.
- `src/styles.css`: remove the `new-year.css` import.
- `src/routes/__root.tsx`: remove the `NewYear` import, `<NewYearSky />` and `<NewYearMidnight />`.
- `src/routes/index.tsx`: remove the `NewYearCard` import and `<NewYearCard />`.
- `startFiles` in `Composer.tsx` can stay.
