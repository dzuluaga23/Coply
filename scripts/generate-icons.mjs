/**
 * Genera los íconos de la PWA a partir de un SVG (sin dependencias externas).
 * Uso: node scripts/generate-icons.mjs
 */
import sharp from "sharp";
import { mkdir, writeFile } from "node:fs/promises";

const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <defs>
    <linearGradient id="bg" x1="64" y1="40" x2="448" y2="472" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#22c55e"/>
      <stop offset="1" stop-color="#15803d"/>
    </linearGradient>
  </defs>
  <rect width="512" height="512" rx="116" fill="url(#bg)"/>
  <rect x="146" y="118" width="198" height="76" rx="32" fill="#bbf7d0"/>
  <path d="M150 150h212c27 0 48 21 48 48v116c0 27-21 48-48 48H150c-27 0-48-21-48-48V198c0-27 21-48 48-48z" fill="#ffffff" opacity="0.96"/>
  <path d="M312 216h50c27 0 48 21 48 48s-21 48-48 48h-50c-27 0-48-21-48-48s21-48 48-48z" fill="#166534"/>
  <circle cx="330" cy="264" r="11" fill="#ffffff"/>
</svg>`;

const svgBuffer = Buffer.from(iconSvg);

await mkdir("public/icons", { recursive: true });

// Íconos del manifest
await sharp(svgBuffer).resize(192, 192).png().toFile("public/icons/icon-192.png");
await sharp(svgBuffer).resize(512, 512).png().toFile("public/icons/icon-512.png");

// Maskable: fondo sólido a sangre y el logo dentro de la zona segura (80%)
const safe = await sharp(svgBuffer).resize(392, 392).png().toBuffer();
await sharp({
  create: {
    width: 512,
    height: 512,
    channels: 4,
    background: "#15803d",
  },
})
  .composite([{ input: safe, gravity: "center" }])
  .png()
  .toFile("public/icons/maskable-512.png");

// Íconos especiales que Next.js sirve por convención
await sharp(svgBuffer).resize(180, 180).png().toFile("src/app/apple-icon.png");
await writeFile("src/app/icon.svg", iconSvg);

// favicon.ico (contenedor ICO con el PNG de 32x32 embebido)
const png32 = await sharp(svgBuffer).resize(32, 32).png().toBuffer();
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reservado
header.writeUInt16LE(1, 2); // tipo: ícono
header.writeUInt16LE(1, 4); // cantidad de imágenes
const entry = Buffer.alloc(16);
entry.writeUInt8(32, 0); // ancho
entry.writeUInt8(32, 1); // alto
entry.writeUInt8(0, 2); // colores de paleta
entry.writeUInt8(0, 3); // reservado
entry.writeUInt16LE(1, 4); // planos
entry.writeUInt16LE(32, 6); // bits por pixel
entry.writeUInt32LE(png32.length, 8);
entry.writeUInt32LE(22, 12); // offset de los datos
await writeFile(
  "src/app/favicon.ico",
  Buffer.concat([header, entry, png32])
);

console.log("Íconos generados ✅");
