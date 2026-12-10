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


import { photoTask, cleanPhotoInstruction } from "../lib/prompts.js";

test("routes uploaded photo requests to analysis, OCR, or editing", () => {
  assert.equal(photoTask("What is in this picture?"), "analyze");
  assert.equal(photoTask("/ocr"), "ocr");
  assert.equal(photoTask("Extract all text from this image"), "ocr");
  assert.equal(photoTask("Convert this picture to text"), "ocr");
  assert.equal(photoTask("/edit remove the background"), "edit");
  assert.equal(photoTask("Change the background of this photo"), "edit");
  assert.equal(photoTask("این عکس رو به متن تبدیل کن"), "ocr");
  assert.equal(photoTask("پس زمینه عکس رو عوض کن"), "edit");
});

test("cleans photo command prefixes without losing the instruction", () => {
  assert.equal(cleanPhotoInstruction("/edit remove the background"), "remove the background");
  assert.equal(cleanPhotoInstruction("/ocr"), "");
});


import { refersToRecentImage } from "../lib/prompts.js";

test("recognizes follow-ups referring to a recent generated or uploaded image", () => {
  assert.equal(refersToRecentImage("What is in this picture?"), true);
  assert.equal(refersToRecentImage("Tell me about the image you generated"), true);
  assert.equal(refersToRecentImage("این عکسی که ساختی چیه؟"), true);
  assert.equal(refersToRecentImage("What is the capital of Germany?"), false);
});
