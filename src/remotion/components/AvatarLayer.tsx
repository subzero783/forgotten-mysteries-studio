import type React from "react";
import { OffthreadVideo } from "remotion";

export type ContinuousAvatarMode =
	| "FULLSCREEN"
	| "PIP_CORNER"
	| "HIDDEN_UNDERNEATH";

export interface AvatarLayerProps {
	src: string;
	mode: ContinuousAvatarMode;
}

/**
 * Single continuously-mounted muted HeyGen Avatar video spanning frames 0..end.
 * Keeping this single <OffthreadVideo> mounted across all beat transitions eliminates
 * decoder tear-down and black/gray flashes when cutting between Avatar and B-roll.
 */
export const AvatarLayer: React.FC<AvatarLayerProps> = ({ src, mode }) => {
	const isPip = mode === "PIP_CORNER";
	const isHidden = mode === "HIDDEN_UNDERNEATH";
	const zIndex = isPip ? 30 : mode === "FULLSCREEN" ? 20 : 0;

	const containerStyle: React.CSSProperties = isPip
		? {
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
				backgroundColor: "#000000",
				opacity: 1,
				zIndex,
			}
		: {
				position: "absolute",
				inset: 0,
				width: "100%",
				height: "100%",
				overflow: "hidden",
				backgroundColor: "#000000",
				opacity: isHidden ? 0 : 1,
				pointerEvents: isHidden ? "none" : undefined,
				zIndex,
			};

	return (
		<div style={containerStyle}>
			<OffthreadVideo
				src={src}
				muted
				pauseWhenBuffering
				style={{
					width: "100%",
					height: "100%",
					objectFit: "cover",
					filter: isPip
						? "contrast(1.04) saturate(0.95)"
						: "contrast(1.03) saturate(0.95)",
				}}
			/>
		</div>
	);
};
