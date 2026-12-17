import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Film } from "lucide-react";
import "../../styles/global.css";

export const metadata: Metadata = {
	title: "Forgotten Mysteries Studio",
	description:
		"End-to-end automated YouTube documentary production studio powered by Gemini, HeyGen, Deepgram, and Remotion on Vercel.",
};

export const viewport: Viewport = {
	width: "device-width",
	initialScale: 1,
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<html lang="en" className="dark">
			<body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased selection:bg-amber-500/30 selection:text-amber-100">
				<div className="min-h-screen flex flex-col bg-[radial-gradient(ellipse_at_top,_rgba(245,158,11,0.06)_0%,_rgba(9,9,11,0)_52%)]">
					<header className="sticky top-0 z-40 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
						<div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
							<Link
								href="/"
								className="flex items-center gap-2.5 text-zinc-100 transition hover:text-amber-400"
							>
								<span className="flex h-8 w-8 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-400">
									<Film className="h-4 w-4" />
								</span>
								<div className="flex flex-col leading-none">
									<span className="text-sm font-semibold tracking-tight">
										Forgotten Mysteries Studio
									</span>
									<span className="text-[10px] uppercase tracking-[0.18em] text-zinc-500">
										Archival Documentary Engine
									</span>
								</div>
							</Link>
							<div className="flex items-center gap-3 text-xs text-zinc-400">
								<span className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/70 px-2.5 py-1 text-[11px] text-zinc-400">
									<span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
									1080p · 30fps · Vercel Native
								</span>
							</div>
						</div>
					</header>
					<main className="flex-1">{children}</main>
				</div>
			</body>
		</html>
	);
}
