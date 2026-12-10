import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Coply · Finanzas de la familia",
    short_name: "Coply",
    description:
      "La app de finanzas del hogar: presupuesto en familia, tarjetas, metas y todo lo que cada uno ve al instante.",
    id: "/",
    start_url: "/panel",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#ffffff",
    theme_color: "#16a34a",
    lang: "es-CO",
    categories: ["finance", "productivity"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Movimientos",
        short_name: "Movimientos",
        url: "/panel/movimientos",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Tarjetas",
        short_name: "Tarjetas",
        url: "/panel/tarjetas",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
      {
        name: "Metas",
        short_name: "Metas",
        url: "/panel/metas",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
