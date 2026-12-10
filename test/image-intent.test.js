import test from "node:test";
import assert from "node:assert/strict";
import { extractImagePrompt, mayBeImageRequest } from "../lib/prompts.js";

test("extracts explicit image commands", () => {
  assert.equal(extractImagePrompt("/image a red fox in a snowy forest"), "a red fox in a snowy forest");
});

test("extracts natural English visual scene requests", () => {
  assert.equal(
    extractImagePrompt("Create a beautiful futuristic city with flying cars and colorful neon lights."),
    "beautiful futuristic city with flying cars and colorful neon lights",
  );
});

test("extracts English requests that explicitly mention an image", () => {
  assert.equal(
    extractImagePrompt("Make me a realistic picture of a golden retriever wearing a business suit."),
    "a golden retriever wearing a business suit",
  );
});

test("extracts Persian image requests", () => {
  assert.equal(extractImagePrompt("لطفاً یه عکس از یک گربه فضانورد بساز"), "یک گربه فضانورد");
});

test("does not classify ordinary questions as image requests", () => {
  assert.equal(mayBeImageRequest("Why do people like futuristic city artwork?"), false);
  assert.equal(mayBeImageRequest("What is the capital of Germany?"), false);
});

test("opens the AI classification gate for unfamiliar visual subjects", () => {
  assert.equal(mayBeImageRequest("Create a steampunk submarine shaped like a violin"), true);
  assert.equal(mayBeImageRequest("Draw my idea for a new board game"), true);
});
test("routes Persian image descriptions without an explicit creation verb", () => {
  assert.equal(mayBeImageRequest("عکس پزشکیان که سوار خر شده"), true);
  assert.equal(mayBeImageRequest("یه تصویر از یک شهر آینده‌نگر"), true);
});
