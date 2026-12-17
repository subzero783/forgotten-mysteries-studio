import type React from "react";
import { AbsoluteFill, Sequence } from "remotion";
import type { DocumentaryProps } from "@/lib/validation/render";
import { ArchivalKenBurns } from "./components/ArchivalKenBurns";
import { AudioTrack } from "./components/AudioTrack";
import { AvatarLayer } from "./components/AvatarLayer";
import { FilmGrainOverlay } from "./components/FilmGrainOverlay";
import { FlowHeroClip } from "./components/FlowHeroClip";
import { LowerThirdCitation } from "./components/LowerThirdCitation";

export const DocumentaryComposition: React.FC<DocumentaryProps> = ({
	heygenBlobUrl,
	ambientAudioUrl,
	sfxMap,
	beats,
}) => {
	return (
		<AbsoluteFill style={{ backgroundColor: "#09090b" }}>
			{beats.map((beat) => {
				const durationInFrames = Math.max(1, beat.endFrame - beat.startFrame);
				const resolvedAssetUrl = beat.cachedBlobUrl ?? beat.selectedAssetUrl;
				const mediaType =
					beat.mediaType ??
					(beat.visualSource === "ARCHIVAL_VIDEO" ? "video" : "image");

				const isFullscreenAvatar =
					beat.visualSource === "AVATAR" || beat.avatarLayout === "FULLSCREEN";
				const showPipAvatar =
					!isFullscreenAvatar && beat.avatarLayout === "PIP_CORNER";

				return (
					<Sequence
						key={`beat-${beat.beatIndex}`}
						from={beat.startFrame}
						durationInFrames={durationInFrames}
						name={`Beat ${beat.beatIndex}: ${beat.sectionName}`}
					>
						<AbsoluteFill>
							{/* 1. Primary visual layer */}
							{isFullscreenAvatar ? (
								<AvatarLayer
									src={heygenBlobUrl}
									mode="FULLSCREEN"
									startFrame={beat.startFrame}
									durationInFrames={durationInFrames}
								/>
							) : beat.visualSource === "GOOGLE_FLOW_HERO" ? (
								<FlowHeroClip
									src={resolvedAssetUrl}
									durationInFrames={durationInFrames}
									sectionName={beat.sectionName}
								/>
							) : (
								<ArchivalKenBurns
									src={resolvedAssetUrl}
									mediaType={mediaType}
									motion={beat.kenBurnsMotion}
									durationInFrames={durationInFrames}
									sectionName={beat.sectionName}
								/>
							)}

							{/* 2. Optional Picture-in-Picture host overlay */}
							{showPipAvatar ? (
								<AvatarLayer
									src={heygenBlobUrl}
									mode="PIP_CORNER"
									startFrame={beat.startFrame}
									durationInFrames={durationInFrames}
								/>
							) : null}

							{/* 3. Optional animated documentary citation bar */}
							{beat.lowerThirdText ? (
								<LowerThirdCitation
									text={beat.lowerThirdText}
									durationInFrames={durationInFrames}
								/>
							) : null}
						</AbsoluteFill>
					</Sequence>
				);
			})}

			{/* 4. Cohesive 35mm documentary film grain & vignette */}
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
