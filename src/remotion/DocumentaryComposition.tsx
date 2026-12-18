import type React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame } from "remotion";
import type { DocumentaryProps } from "@/lib/validation/render";
import { ArchivalKenBurns } from "./components/ArchivalKenBurns";
import { AudioTrack } from "./components/AudioTrack";
import {
	AvatarLayer,
	type ContinuousAvatarMode,
} from "./components/AvatarLayer";
import { FilmGrainOverlay } from "./components/FilmGrainOverlay";
import { FlowHeroClip } from "./components/FlowHeroClip";
import { LowerThirdCitation } from "./components/LowerThirdCitation";

export const DocumentaryComposition: React.FC<DocumentaryProps> = ({
	heygenBlobUrl,
	ambientAudioUrl,
	sfxMap,
	beats,
}) => {
	const frame = useCurrentFrame();

	// Locate active beat for the current global frame to style the always-mounted Avatar layer
	const activeBeat =
		beats.find((b) => frame >= b.startFrame && frame < b.endFrame) ??
		beats[beats.length - 1];

	let avatarMode: ContinuousAvatarMode = "FULLSCREEN";
	if (activeBeat) {
		const isFullscreenAvatar =
			activeBeat.visualSource === "AVATAR" ||
			activeBeat.avatarLayout === "FULLSCREEN";

		if (isFullscreenAvatar) {
			avatarMode = "FULLSCREEN";
		} else if (activeBeat.avatarLayout === "PIP_CORNER") {
			avatarMode = "PIP_CORNER";
		} else {
			avatarMode = "HIDDEN_UNDERNEATH";
		}
	}

	return (
		<AbsoluteFill style={{ backgroundColor: "#09090b" }}>
			{/* 1. Continuous always-mounted Avatar video (zIndex 0 underneath / 20 fullscreen / 30 PiP) */}
			<AvatarLayer src={heygenBlobUrl} mode={avatarMode} />

			{/* 2. Premounted B-roll layer (zIndex 10 sits above HIDDEN_UNDERNEATH Avatar, below FULLSCREEN/PIP) */}
			<AbsoluteFill style={{ zIndex: 10 }}>
				{beats.map((beat) => {
					const isAvatarFullscreen =
						beat.visualSource === "AVATAR" ||
						beat.avatarLayout === "FULLSCREEN";
					if (isAvatarFullscreen) return null;

					const durationInFrames = Math.max(1, beat.endFrame - beat.startFrame);
					const resolvedAssetUrl = beat.cachedBlobUrl ?? beat.selectedAssetUrl;
					const mediaType =
						beat.mediaType ??
						(beat.visualSource === "ARCHIVAL_VIDEO" ||
						beat.visualSource === "GOOGLE_FLOW_HERO"
							? "video"
							: "image");

					return (
						<Sequence
							key={`broll-${beat.beatIndex}`}
							from={beat.startFrame}
							durationInFrames={durationInFrames}
							premountFor={30}
							name={`B-Roll Beat ${beat.beatIndex}: ${beat.sectionName}`}
						>
							{beat.visualSource === "GOOGLE_FLOW_HERO" ? (
								<FlowHeroClip
									src={resolvedAssetUrl}
									durationInFrames={durationInFrames}
									sectionName={beat.sectionName}
									mediaStartSeconds={beat.mediaStartSeconds ?? 0}
								/>
							) : (
								<ArchivalKenBurns
									src={resolvedAssetUrl}
									mediaType={mediaType}
									motion={beat.kenBurnsMotion ?? "STATIC"}
									durationInFrames={durationInFrames}
									sectionName={beat.sectionName}
									mediaStartSeconds={beat.mediaStartSeconds ?? 0}
								/>
							)}
						</Sequence>
					);
				})}
			</AbsoluteFill>

			{/* 3. Lower-third archival citations (zIndex 35 sits above B-roll and Avatar) */}
			<AbsoluteFill style={{ zIndex: 35, pointerEvents: "none" }}>
				{beats.map((beat) => {
					if (!beat.lowerThirdText) return null;
					const durationInFrames = Math.max(1, beat.endFrame - beat.startFrame);
					return (
						<Sequence
							key={`citation-${beat.beatIndex}`}
							from={beat.startFrame}
							durationInFrames={durationInFrames}
							name={`Citation Beat ${beat.beatIndex}`}
						>
							<LowerThirdCitation
								text={beat.lowerThirdText}
								durationInFrames={durationInFrames}
							/>
						</Sequence>
					);
				})}
			</AbsoluteFill>

			{/* 4. Cohesive 35mm documentary film grain & vignette (zIndex 40) */}
			<FilmGrainOverlay />

			{/* 5. Uninterrupted master narration + optional ambient bed & SFX cues */}
			<AudioTrack
				heygenBlobUrl={heygenBlobUrl}
				ambientAudioUrl={ambientAudioUrl}
				beats={beats}
				sfxMap={sfxMap}
			/>
		</AbsoluteFill>
	);
};
