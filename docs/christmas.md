# Christmas 2026

Shows only on December 24 and 25, 2026, by the clock on each person's phone. No database changes.

To take the code out, merge the open pull request called "Take out Christmas 2026". By hand:

- Delete `src/components/Christmas.tsx`, `src/lib/christmas.ts`, `src/christmas.css`, `src/test/christmas.test.tsx` and this file.
- `src/styles.css`: remove the `christmas.css` import.
- `src/routes/__root.tsx`: remove the `Christmas` import, `<ChristmasDecor />` and `<ChristmasHello />`.
- `src/routes/index.tsx`: remove the `ChristmasCard` import and `<ChristmasCard />`.
- `src/components/LiveRoomView.tsx`: remove the `LiveLights` import and the line that uses it.
- `src/components/AnnouncementCard.tsx`: remove the two Christmas imports and everything that uses `christmas`. `aboutHolidays()` in `src/lib/announcement.ts` goes too.

Posts tagged #wontchangechristmas are people's own and stay.
