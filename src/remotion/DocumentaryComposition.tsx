import type React from "react";
import { AbsoluteFill, Sequence, useCurrentFrame, useVideoConfig } from "remotion";
import {
	resolveOverlayWindows,
	type DocumentaryProps,
} from "../lib/validation/render";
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
	const { fps, durationInFrames: totalFrames } = useVideoConfig();

	const overlayWindows = resolveOverlayWindows(beats, totalFrames, fps);
	const overlayByBeatIndex = new Map(
		overlayWindows.map((win) => [win.beatIndex, win]),
	);

	// Drive continuous Avatar layer from the active resolved overlay window at current frame
	const activeOverlay =
		overlayWindows.find((w) => frame >= w.from && frame < w.end) ?? null;

	let avatarMode: ContinuousAvatarMode = "FULLSCREEN";
	if (activeOverlay) {
		avatarMode =
			activeOverlay.beat.avatarLayout === "PIP_CORNER"
				? "PIP_CORNER"
				: "HIDDEN_UNDERNEATH";
	}

	return (
		<AbsoluteFill style={{ backgroundColor: "#09090b" }}>
			{/* 1. Continuous always-mounted Avatar video (zIndex 0 underneath / 20 fullscreen / 30 PiP) */}
			<AvatarLayer src={heygenBlobUrl} mode={avatarMode} />

			{/* 2. Premounted B-roll layer driven by resolved overlay windows (zIndex 10) */}
			<AbsoluteFill style={{ zIndex: 10 }}>
				{overlayWindows.map((win) => {
					const { beat, from, durationInFrames } = win;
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
							from={from}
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

			{/* 3. Lower-third archival citations synced to resolved overlay windows (zIndex 35) */}
			<AbsoluteFill style={{ zIndex: 35, pointerEvents: "none" }}>
				{beats.map((beat) => {
					if (!beat.lowerThirdText) return null;

					const resolvedWin = overlayByBeatIndex.get(beat.beatIndex);
					const isAvatarBeat =
						beat.visualSource === "AVATAR" ||
						beat.avatarLayout === "FULLSCREEN";

					// Non-avatar beats follow their resolved overlay window; avatar beats use beat frames
					if (!resolvedWin && !isAvatarBeat) {
						return null;
					}

					const from = resolvedWin ? resolvedWin.from : beat.startFrame;
					const durationInFrames = resolvedWin
						? resolvedWin.durationInFrames
						: Math.max(1, beat.endFrame - beat.startFrame);

					return (
						<Sequence
							key={`citation-${beat.beatIndex}`}
							from={from}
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
