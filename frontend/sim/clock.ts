// The preview's clock: Thursday 2026-12-24 at 14:20 local time (?at=HH:MM for
// another time), running on from page load. Scenes and screenshots then show
// the same day every run. Imported before the card, which reads Date.now().
const params = new URLSearchParams(location.search);
const [h, m] = (params.get("at") ?? "14:20").split(":").map(Number);
const base = new Date(2026, 11, 24, h, m, 0).getTime();
const realNow = Date.now.bind(Date);
const start = realNow();
Date.now = () => base + (realNow() - start);

export {};
