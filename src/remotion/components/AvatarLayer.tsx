import type React from "react";
import {
	AbsoluteFill,
	interpolate,
	OffthreadVideo,
	useCurrentFrame,
} from "remotion";

export interface AvatarLayerProps {
	src: string;
	mode: "FULLSCREEN" | "PIP_CORNER";
	startFrame: number;
	durationInFrames: number;
}

export const AvatarLayer: React.FC<AvatarLayerProps> = ({
	src,
	mode,
	startFrame,
	durationInFrames,
}) => {
	const frame = useCurrentFrame();
	const fadeFrames = Math.min(8, Math.max(1, Math.floor(durationInFrames / 4)));
	const opacity = interpolate(frame, [0, fadeFrames], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});

	if (mode === "FULLSCREEN") {
		return (
			<AbsoluteFill style={{ backgroundColor: "#09090b", opacity }}>
				<OffthreadVideo
					src={src}
					startFrom={startFrame}
					muted
					style={{
						width: "100%",
						height: "100%",
						objectFit: "cover",
						filter: "contrast(1.03) saturate(0.95)",
					}}
				/>
			</AbsoluteFill>
		);
	}

	return (
		<div
			style={{
				position: "absolute",
				right: 48,
				bottom: 48,
				width: 400,
				height: 225,
				borderRadius: 14,
				overflow: "hidden",
				border: "1.5px solid rgba(245, 158, 11, 0.45)",
				boxShadow:
					"0 20px 50px rgba(0, 0, 0, 0.78), 0 0 0 1px rgba(255, 255, 255, 0.08) inset",
				backgroundColor: "#09090b",
				opacity,
				zIndex: 20,
			}}
		>
			<OffthreadVideo
				src={src}
				startFrom={startFrame}
				muted
				style={{
					width: "100%",
					height: "100%",
					objectFit: "cover",
					filter: "contrast(1.04) saturate(0.95)",
				}}
			/>
		</div>
	);
};
