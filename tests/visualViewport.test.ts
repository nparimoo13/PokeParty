import { describe, expect, it } from "vitest";
import { KEYBOARD_OPEN_PX, keyboardGap } from "../src/lib/useVisualViewport";

describe("keyboardGap", () => {
  it("is zero when the visual viewport fills the layout viewport", () => {
    expect(keyboardGap(844, 844, 0)).toBe(0);
  });

  it("is the covered strip when the keyboard shrinks the visual viewport", () => {
    expect(keyboardGap(844, 480, 0)).toBe(364);
    expect(keyboardGap(844, 400, 40)).toBe(404);
  });

  it("never goes negative if the visual viewport is reported larger", () => {
    expect(keyboardGap(800, 900, 0)).toBe(0);
  });

  it("treats a phone keyboard as open and a URL-bar twitch as closed", () => {
    expect(keyboardGap(844, 480, 0) >= KEYBOARD_OPEN_PX).toBe(true);
    expect(keyboardGap(844, 790, 0) >= KEYBOARD_OPEN_PX).toBe(false);
  });
});
