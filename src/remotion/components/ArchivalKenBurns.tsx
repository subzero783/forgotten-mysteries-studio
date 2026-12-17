import type React from "react";
import {
	AbsoluteFill,
	Img,
	interpolate,
	OffthreadVideo,
	useCurrentFrame,
} from "remotion";
import type { KenBurnsMotion } from "@/lib/validation/pipeline";

export interface ArchivalKenBurnsProps {
	src: string | null;
	mediaType: "image" | "video";
	motion: KenBurnsMotion;
	durationInFrames: number;
	sectionName: string;
}

function getMotionTransform(
	frame: number,
	durationInFrames: number,
	motion: KenBurnsMotion,
): string {
	const safeEnd = Math.max(1, durationInFrames);

	switch (motion) {
		case "SLOW_ZOOM_IN": {
			const scale = interpolate(frame, [0, safeEnd], [1.0, 1.12], {
				extrapolateLeft: "clamp",
				extrapolateRight: "clamp",
			});
			return `scale(${scale.toFixed(4)})`;
		}
		case "SLOW_ZOOM_OUT": {
			const scale = interpolate(frame, [0, safeEnd], [1.12, 1.0], {
				extrapolateLeft: "clamp",
				extrapolateRight: "clamp",
			});
			return `scale(${scale.toFixed(4)})`;
		}
		case "PAN_LEFT": {
			const tx = interpolate(frame, [0, safeEnd], [3.5, -3.5], {
				extrapolateLeft: "clamp",
				extrapolateRight: "clamp",
			});
			return `scale(1.1) translateX(${tx.toFixed(3)}%)`;
		}
		case "PAN_RIGHT": {
			const tx = interpolate(frame, [0, safeEnd], [-3.5, 3.5], {
				extrapolateLeft: "clamp",
				extrapolateRight: "clamp",
			});
			return `scale(1.1) translateX(${tx.toFixed(3)}%)`;
		}
		case "STATIC":
		default:
			return "scale(1.02)";
	}
}

export const ArchivalKenBurns: React.FC<ArchivalKenBurnsProps> = ({
	src,
	mediaType,
	motion,
	durationInFrames,
	sectionName,
}) => {
	const frame = useCurrentFrame();
	const fadeFrames = Math.min(6, Math.max(1, Math.floor(durationInFrames / 4)));
	const opacity = interpolate(frame, [0, fadeFrames], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
	});

	const transform = getMotionTransform(frame, durationInFrames, motion);

	if (!src) {
		return (
			<AbsoluteFill
				style={{
					backgroundColor: "#0c0c10",
					justifyContent: "center",
					alignItems: "center",
					color: "rgba(244, 244, 245, 0.45)",
					fontFamily: "system-ui, -apple-system, sans-serif",
					letterSpacing: "0.14em",
					textTransform: "uppercase",
					fontSize: 22,
				}}
			>
				<div>Archival Asset Pending · {sectionName}</div>
			</AbsoluteFill>
		);
	}

	const sharedStyle: React.CSSProperties = {
		width: "100%",
		height: "100%",
		objectFit: "cover",
		transform,
		transformOrigin: "center center",
		filter: "contrast(1.06) brightness(0.92) saturate(0.86)",
		willChange: "transform",
	};

	return (
		<AbsoluteFill
			style={{
				backgroundColor: "#09090b",
				overflow: "hidden",
				opacity,
			}}
		>
			{mediaType === "video" ? (
				<OffthreadVideo src={src} muted style={sharedStyle} />
			) : (
				<Img src={src} style={sharedStyle} />
			)}
		</AbsoluteFill>
	);
};
