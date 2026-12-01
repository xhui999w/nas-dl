import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "拾链 LinkHarbor",
  description: "把视频和文档下载到 NAS，把网页保存到 Obsidian。",
  icons: {
    icon: "/nasflow-icon.png",
    apple: "/nasflow-icon.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
