import type React from "react";
import {
	AbsoluteFill,
	interpolate,
	OffthreadVideo,
	useCurrentFrame,
} from "remotion";

export interface FlowHeroClipProps {
	src: string | null;
	durationInFrames: number;
	sectionName: string;
}

export const FlowHeroClip: React.FC<FlowHeroClipProps> = ({
	src,
	durationInFrames,
	sectionName,
}) => {
	const frame = useCurrentFrame();
	const fadeFrames = Math.min(8, Math.max(1, Math.floor(durationInFrames / 4)));
	const opacity = interpolate(frame, [0, fadeFrames], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});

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
				muted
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
