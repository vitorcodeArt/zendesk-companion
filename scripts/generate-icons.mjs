// Gera todos os ícones a partir de src/brand/. Uso: npm run icons
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import pngToIco from "png-to-ico";
import sharp from "sharp";

const path = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const full = await readFile(path("src/brand/icon.svg"), "utf8");
const small = await readFile(path("src/brand/icon-small.svg"), "utf8");

/** Variante sem cantos: fundo sangrando até a borda e a arte reduzida no centro. */
const flat = (svg, scale) =>
  svg
    .replace(/<rect [^>]*\/>/, `<rect width="64" height="64" fill="#191919"/><g transform="translate(32 32) scale(${scale}) translate(-32 -32)">`)
    .replace("</svg>", "</g></svg>");

// a densidade faz o SVG (64 px) ser rasterizado já no tamanho final, sem ampliar
const png = (svg, size) => sharp(Buffer.from(svg), { density: (72 * size) / 64 }).resize(size, size).png().toBuffer();
const save = async (file, svg, size) => writeFile(path(file), await png(svg, size));

await copyFile(path("src/brand/icon-small.svg"), path("src/app/icon.svg"));
await writeFile(path("src/app/favicon.ico"), await pngToIco([await png(small, 16), await png(small, 32), await png(full, 48)]));
await save("src/app/apple-icon.png", flat(full, 0.8), 180); // o iOS aplica a própria máscara
await save("public/icons/icon-192.png", full, 192);
await save("public/icons/icon-512.png", full, 512);
await save("public/icons/maskable-512.png", flat(full, 0.85), 512); // arte em ~62% da largura: dentro da zona segura
console.log("Ícones gerados.");
