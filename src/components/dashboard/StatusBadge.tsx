"use client";

import { STATUS_LABEL, type EpisodeStatus } from "@/types/episode";

const STATUS_STYLES: Record<EpisodeStatus, string> = {
	DRAFT: "border-zinc-700 bg-zinc-800/80 text-zinc-300",
	SCRIPTED: "border-sky-500/30 bg-sky-500/10 text-sky-300",
	AVATAR_PENDING: "border-amber-500/30 bg-amber-500/10 text-amber-300",
	AVATAR_READY: "border-amber-400/40 bg-amber-500/15 text-amber-200",
	ASSETS_REVIEW: "border-violet-500/30 bg-violet-500/10 text-violet-300",
	RENDERING: "border-orange-500/40 bg-orange-500/15 text-orange-300",
	COMPLETED: "border-emerald-500/35 bg-emerald-500/15 text-emerald-300",
	FAILED: "border-red-500/40 bg-red-500/15 text-red-300",
};

export function StatusBadge({ status }: { status: EpisodeStatus }) {
	const isActive = status === "AVATAR_PENDING" || status === "RENDERING";
	return (
		<span
			className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium tracking-wide ${STATUS_STYLES[status]}`}
		>
			{isActive ? (
				<span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" />
			) : null}
			{STATUS_LABEL[status]}
		</span>
	);
}
