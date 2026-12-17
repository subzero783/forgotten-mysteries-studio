"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, X } from "lucide-react";

interface NewEpisodeDrawerProps {
	open: boolean;
	onClose: () => void;
}

export function NewEpisodeDrawer({ open, onClose }: NewEpisodeDrawerProps) {
	const router = useRouter();
	const [title, setTitle] = useState("");
	const [topic, setTopic] = useState("");
	const [relatedVideoTopic, setRelatedVideoTopic] = useState("");
	const [sourceText, setSourceText] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	if (!open) return null;

	async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
		e.preventDefault();
		setError(null);
		setSubmitting(true);

		try {
			const res = await fetch("/api/episodes", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					title,
					topic,
					relatedVideoTopic,
					sourceText,
				}),
			});

			const data = (await res.json()) as {
				episode?: { _id: string };
				error?: string;
				details?: Array<{ message: string }>;
			};

			if (!res.ok || !data.episode?._id) {
				const detail = data.details?.[0]?.message;
				throw new Error(detail || data.error || "Failed to create episode");
			}

			router.push(`/episodes/${data.episode._id}`);
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to create episode");
			setSubmitting(false);
		}
	}

	return (
		<div className="fixed inset-0 z-50 flex justify-end bg-black/75 backdrop-blur-sm">
			<div className="flex h-full w-full max-w-xl flex-col border-l border-zinc-800 bg-zinc-950 shadow-2xl">
				<div className="flex items-center justify-between border-b border-zinc-800 px-6 py-4">
					<div>
						<h2 className="text-base font-semibold text-zinc-100">
							New Documentary Episode
						</h2>
						<p className="text-xs text-zinc-400">
							Paste your raw historical research notes to initialize the 5-step
							production pipeline.
						</p>
					</div>
					<button
						type="button"
						onClick={onClose}
						disabled={submitting}
						className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100"
						aria-label="Close drawer"
					>
						<X className="h-4 w-4" />
					</button>
				</div>

				<form
					onSubmit={handleSubmit}
					className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5"
				>
					{error ? (
						<div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200">
							{error}
						</div>
					) : null}

					<label className="flex flex-col gap-1.5">
						<span className="text-xs font-medium text-zinc-300">
							Working Episode Title *
						</span>
						<input
							type="text"
							required
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							placeholder="e.g., Project MKUltra: The Missing 1953 Ledger"
							className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500/70 focus:outline-none"
						/>
					</label>

					<label className="flex flex-col gap-1.5">
						<span className="text-xs font-medium text-zinc-300">
							Core Mystery / Investigation Topic *
						</span>
						<input
							type="text"
							required
							value={topic}
							onChange={(e) => setTopic(e.target.value)}
							placeholder="e.g., Declassified CIA financial records and destroyed 1973 files"
							className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500/70 focus:outline-none"
						/>
					</label>

					<label className="flex flex-col gap-1.5">
						<span className="text-xs font-medium text-zinc-300">
							Related Video Topic (End-Screen Bridge)
						</span>
						<input
							type="text"
							value={relatedVideoTopic}
							onChange={(e) => setRelatedVideoTopic(e.target.value)}
							placeholder="e.g., Operation Paperclip's hidden archives"
							className="rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-500/70 focus:outline-none"
						/>
					</label>

					<label className="flex flex-1 flex-col gap-1.5">
						<div className="flex items-center justify-between">
							<span className="text-xs font-medium text-zinc-300">
								Raw Source Material *
							</span>
							<span className="text-[11px] text-zinc-500">
								{sourceText.trim().length.toLocaleString()} chars
							</span>
						</div>
						<textarea
							required
							minLength={20}
							rows={11}
							value={sourceText}
							onChange={(e) => setSourceText(e.target.value)}
							placeholder="Paste declassified excerpts, historical timelines, archival citations, or research notes (minimum 20 characters)..."
							className="flex-1 resize-none rounded-lg border border-zinc-800 bg-zinc-900 p-3 font-mono text-xs leading-relaxed text-zinc-200 placeholder:text-zinc-600 focus:border-amber-500/70 focus:outline-none"
						/>
					</label>

					<div className="flex items-center justify-end gap-2.5 border-t border-zinc-800 pt-4">
						<button
							type="button"
							onClick={onClose}
							disabled={submitting}
							className="rounded-lg border border-zinc-800 bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800"
						>
							Cancel
						</button>
						<button
							type="submit"
							disabled={submitting}
							className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-amber-400 disabled:opacity-60"
						>
							{submitting ? (
								<Loader2 className="h-3.5 w-3.5 animate-spin" />
							) : (
								<Plus className="h-3.5 w-3.5" />
							)}
							{submitting ? "Creating..." : "Create & Open Studio"}
						</button>
					</div>
				</form>
			</div>
		</div>
	);
}
