import type { Metadata, Viewport } from "next";
import { Noto_Serif_Tibetan } from "next/font/google";
import { t } from "@/messages";
import "./globals.css";

// Applied to every element with lang="dz" via the :lang(dz) rule in globals.css.
const notoSerifTibetan = Noto_Serif_Tibetan({
  subsets: ["tibetan"],
  variable: "--font-noto-serif-tibetan",
  display: "swap",
});

export const metadata: Metadata = {
  title: { default: t("app.name"), template: `%s · ${t("app.name")}` },
  description: "Recording Tshangla words in Dzongkha script.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f7" },
    { media: "(prefers-color-scheme: dark)", color: "#000000" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${notoSerifTibetan.variable} antialiased`}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
