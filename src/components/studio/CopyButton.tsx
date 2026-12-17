"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyButtonProps {
	text: string;
	label?: string;
	className?: string;
}

export function CopyButton({
	text,
	label = "Copy",
	className = "",
}: CopyButtonProps) {
	const [copied, setCopied] = useState(false);

	async function handleCopy() {
		if (!text) return;
		try {
			await navigator.clipboard.writeText(text);
			setCopied(true);
			setTimeout(() => setCopied(false), 1800);
		} catch {
			// Fallback if clipboard API unavailable
		}
	}

	return (
		<button
			type="button"
			onClick={() => void handleCopy()}
			disabled={!text}
			className={`inline-flex items-center gap-1.5 rounded-md border border-zinc-700/80 bg-zinc-800/80 px-2.5 py-1 text-[11px] font-medium text-zinc-200 transition hover:border-amber-500/50 hover:text-amber-200 disabled:opacity-40 ${className}`}
		>
			{copied ? (
				<>
					<Check className="h-3 w-3 text-emerald-400" />
					<span className="text-emerald-300">Copied</span>
				</>
			) : (
				<>
					<Copy className="h-3 w-3" />
					<span>{label}</span>
				</>
			)}
		</button>
	);
}
