import test from "node:test";
import assert from "node:assert/strict";
import { normalizeText, extractImagePrompt, MAX_TEXT_LENGTH } from "../lib/prompts.js";

test("normalizeText trims and limits user input", () => {
  assert.equal(normalizeText("  hello  "), "hello");
  assert.equal(normalizeText("x".repeat(MAX_TEXT_LENGTH + 10)).length, MAX_TEXT_LENGTH);
  assert.equal(normalizeText(null), "");
});

test("extractImagePrompt handles image command and bot suffix", () => {
  assert.equal(extractImagePrompt("/image a blue fox"), "a blue fox");
  assert.equal(extractImagePrompt("/image@ExampleBot a blue fox"), "a blue fox");
  assert.equal(extractImagePrompt("/image"), "");
  assert.equal(extractImagePrompt("hello"), "");
});
