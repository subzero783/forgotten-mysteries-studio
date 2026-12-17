import type React from "react";
import { Audio, Sequence } from "remotion";
import type { DocumentaryBeatProp } from "@/lib/validation/render";

export interface AudioTrackProps {
	heygenBlobUrl: string;
	ambientAudioUrl?: string | null;
	beats: DocumentaryBeatProp[];
	sfxMap?: Record<string, string>;
}

function resolveSfxAudioUrl(
	sfxCue: string | null,
	sfxMap?: Record<string, string>,
): string | null {
	if (!sfxCue || !sfxMap) return null;
	const normalizedCue = sfxCue.trim().toLowerCase();
	if (!normalizedCue) return null;

	// Exact key match first
	if (sfxMap[normalizedCue]) {
		return sfxMap[normalizedCue];
	}

	// Substring keyword match (e.g. "paper folder" matches "[SFX: Paper folder sliding across desk]")
	for (const [keyword, audioUrl] of Object.entries(sfxMap)) {
		const normKey = keyword.trim().toLowerCase();
		if (normKey && normalizedCue.includes(normKey)) {
			return audioUrl;
		}
	}

	return null;
}

/**
 * Continuous master narration track from HeyGen's Vercel Blob MP4 (frame 0 -> end),
 * plus optional ducked ambient documentary bed (volume=0.12) and timed [SFX] cues.
 */
export const AudioTrack: React.FC<AudioTrackProps> = ({
	heygenBlobUrl,
	ambientAudioUrl,
	beats,
	sfxMap,
}) => {
	return (
		<>
			{/* Uninterrupted master voiceover track */}
			<Audio src={heygenBlobUrl} volume={1} />

			{/* Optional softly ducked ambient documentary music bed */}
			{ambientAudioUrl ? (
				<Audio src={ambientAudioUrl} loop volume={0.12} />
			) : null}

			{/* Optional timed [SFX] cues */}
			{sfxMap
				? beats.map((beat) => {
						const sfxUrl = resolveSfxAudioUrl(beat.sfxCue, sfxMap);
						if (!sfxUrl) return null;
						const beatDuration = Math.max(1, beat.endFrame - beat.startFrame);
						return (
							<Sequence
								key={`sfx-${beat.beatIndex}`}
								from={beat.startFrame}
								durationInFrames={Math.min(150, beatDuration)}
							>
								<Audio src={sfxUrl} volume={0.32} />
							</Sequence>
						);
					})
				: null}
		</>
	);
};
