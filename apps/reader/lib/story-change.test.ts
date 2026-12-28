import { expect, it } from "vitest";
import { storyChange } from "./story-text";

const old = { title: "Decyzja rady", summary: "Rada zakończyła obrady. Stopa wynosi 5%." };
it("compares changed numbers without repeating unchanged sentences", () => {
  expect(storyChange({ ...old, summary: "Rada zakończyła obrady. Stopa wynosi 4%." }, old))
    .toEqual({ before: "Stopa wynosi 5%.", now: "Stopa wynosi 4%." });
});
it("does not claim a new fact for an extra source or reordered sentences", () => {
  expect(storyChange(old, old)).toBeNull();
  expect(storyChange({ ...old, summary: "Stopa wynosi 5%. Rada zakończyła obrady." }, old)).toBeNull();
});
it("shows additions without pairing them to unrelated text", () => {
  expect(storyChange({ ...old, summary: old.summary + " Kolejne obrady w maju." }, old))
    .toEqual({ now: "Kolejne obrady w maju." });
});
