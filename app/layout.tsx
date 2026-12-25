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

const themeInitScript = `
(function(){
  try {
    var saved = localStorage.getItem("linkharbor-theme");
    var theme = (saved === "light" || saved === "dark") ? saved : "dark";
    document.documentElement.dataset.theme = theme;
  } catch (e) {
    document.documentElement.dataset.theme = "dark";
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
