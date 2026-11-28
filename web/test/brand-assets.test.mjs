import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const built = new URL("../dist/", import.meta.url);
const source = new URL("../", import.meta.url);
const html = readFileSync(new URL("index.html", built), "utf8");

test("the built page loads the approved raster artwork from the same site", () => {
  const images = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(images.sort(), ["./assets/device.webp", "./assets/hero.webp", "./assets/icon.png", "./assets/wordmark.webp"]);
  for (const file of [...images, "./assets/banner.webp"]) {
    const data = readFileSync(new URL(file, built));
    assert.deepEqual(data, readFileSync(new URL(file, source)));
    if (file.endsWith(".png")) assert.equal(data.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    else assert.equal(data.subarray(8, 12).toString("ascii"), "WEBP");
  }
  for (const name of ["index.html", "style.css", "main.js"]) {
    assert.doesNotMatch(readFileSync(new URL(name, built), "utf8"), /<svg\b|image\/svg\+xml|\.svg\b/i);
  }
});
