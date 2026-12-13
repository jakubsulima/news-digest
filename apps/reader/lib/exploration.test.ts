import { expect, it } from "vitest";
import { explore } from "./exploration";

it("keeps every tenth exploration choice, including candidates displaced by earlier slots", () => {
  for (const size of [10, 11, 99, 501]) {
    const input = Array.from({ length: size }, (_, i) => ({ i, chosen: false }));
    const candidates = input.filter((item) => item.i % 5 !== 0).sort((a, b) => ((a.i * 37) % 101) - ((b.i * 37) % 101));
    const expected = [...input];
    const mark = (item: (typeof input)[number]) => ({ ...item, chosen: true });
    for (let slot = 9; slot < size; slot += 10) {
      const picked = candidates.find((item) => expected.indexOf(item) > slot);
      if (!picked) continue;
      expected[expected.indexOf(picked)] = expected[slot];
      expected[slot] = mark(picked);
    }
    expect(explore([...input], candidates, mark)).toEqual(expected);
  }
});
