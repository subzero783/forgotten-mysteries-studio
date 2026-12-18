import type React from "react";
import { AbsoluteFill, OffthreadVideo, useVideoConfig } from "remotion";

export interface FlowHeroClipProps {
	src: string | null;
	durationInFrames: number;
	sectionName: string;
	mediaStartSeconds?: number;
}

export const FlowHeroClip: React.FC<FlowHeroClipProps> = ({
	src,
	sectionName,
	mediaStartSeconds = 0,
}) => {
	const { fps } = useVideoConfig();
	const startFrom = Math.max(0, Math.round((mediaStartSeconds ?? 0) * fps));

	if (!src) {
		return (
			<AbsoluteFill
				style={{
					backgroundColor: "#000000",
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
				backgroundColor: "#000000",
				overflow: "hidden",
				opacity: 1,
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
