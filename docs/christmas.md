# Christmas 2026

Shows only on December 24 and 25, 2026, by the clock on each person's phone. No database changes.

To take the code out, open its pull request on GitHub, press Revert, and merge the pull request that makes. By hand:

- Delete `src/components/Christmas.tsx`, `src/lib/christmas.ts`, `src/christmas.css`, `src/test/christmas.test.tsx` and this file.
- `src/styles.css`: remove the `christmas.css` import.
- `src/routes/__root.tsx`: remove the `Christmas` import, `<ChristmasDecor />` and `<ChristmasHello />`.
- `src/routes/index.tsx`: remove the `ChristmasCard` import and `<ChristmasCard />`.

Posts tagged #wontchangechristmas are people's own and stay.
