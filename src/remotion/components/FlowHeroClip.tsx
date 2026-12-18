import type React from "react";
import {
	AbsoluteFill,
	interpolate,
	OffthreadVideo,
	useCurrentFrame,
	useVideoConfig,
} from "remotion";

export interface FlowHeroClipProps {
	src: string | null;
	durationInFrames: number;
	sectionName: string;
	mediaStartSeconds?: number;
}

export const FlowHeroClip: React.FC<FlowHeroClipProps> = ({
	src,
	durationInFrames,
	sectionName,
	mediaStartSeconds = 0,
}) => {
	const frame = useCurrentFrame();
	const { fps } = useVideoConfig();
	const fadeFrames = Math.min(8, Math.max(1, Math.floor(durationInFrames / 4)));
	const opacity = interpolate(frame, [0, fadeFrames], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});
	const startFrom = Math.max(0, Math.round((mediaStartSeconds ?? 0) * fps));

	if (!src) {
		return (
			<AbsoluteFill
				style={{
					background:
						"radial-gradient(circle at 50% 45%, #1c1917 0%, #09090b 75%)",
					justifyContent: "center",
					alignItems: "center",
					color: "rgba(245, 158, 11, 0.7)",
					fontFamily: "system-ui, -apple-system, sans-serif",
					letterSpacing: "0.14em",
					textTransform: "uppercase",
					fontSize: 22,
				}}
			>
				<div>Google Flow Hero Clip Pending · {sectionName}</div>
			</AbsoluteFill>
		);
	}

	return (
		<AbsoluteFill
			style={{
				backgroundColor: "#09090b",
				overflow: "hidden",
				opacity,
			}}
		>
			<OffthreadVideo
				src={src}
				startFrom={startFrom}
				muted
				pauseWhenBuffering
				style={{
					width: "100%",
					height: "100%",
					objectFit: "cover",
					filter: "contrast(1.04) brightness(0.95)",
				}}
			/>
		</AbsoluteFill>
	);
};
