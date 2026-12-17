import type React from "react";
import { Easing, interpolate, useCurrentFrame } from "remotion";

export interface LowerThirdCitationProps {
	text: string;
	durationInFrames: number;
}

export const LowerThirdCitation: React.FC<LowerThirdCitationProps> = ({
	text,
	durationInFrames,
}) => {
	const frame = useCurrentFrame();

	const enterDuration = Math.min(14, Math.max(2, Math.floor(durationInFrames / 3)));
	const exitDuration = Math.min(10, Math.max(2, Math.floor(durationInFrames / 4)));
	const exitStart = Math.max(enterDuration, durationInFrames - exitDuration);

	const enterProgress = interpolate(frame, [0, enterDuration], [0, 1], {
		extrapolateLeft: "clamp",
		extrapolateRight: "clamp",
		easing: Easing.out(Easing.cubic),
	});

	const exitProgress = interpolate(
		frame,
		[exitStart, durationInFrames],
		[1, 0],
		{
			extrapolateLeft: "clamp",
			extrapolateRight: "clamp",
			easing: Easing.in(Easing.cubic),
		},
	);

	const opacity = Math.min(enterProgress, exitProgress);
	const translateX = interpolate(enterProgress, [0, 1], [-28, 0]);

	return (
		<div
			style={{
				position: "absolute",
				left: 60,
				bottom: 62,
				maxWidth: 1120,
				opacity,
				transform: `translateX(${translateX.toFixed(2)}px)`,
				zIndex: 30,
				pointerEvents: "none",
			}}
		>
			<div
				style={{
					display: "inline-flex",
					alignItems: "stretch",
					backgroundColor: "rgba(9, 9, 11, 0.82)",
					border: "1px solid rgba(255, 255, 255, 0.12)",
					borderRadius: 8,
					boxShadow: "0 14px 36px rgba(0, 0, 0, 0.65)",
					overflow: "hidden",
				}}
			>
				<div
					style={{
						width: 5,
						backgroundColor: "#f59e0b",
						flexShrink: 0,
					}}
				/>
				<div
					style={{
						padding: "14px 24px",
						display: "flex",
						flexDirection: "column",
						gap: 4,
					}}
				>
					<span
						style={{
							fontSize: 13,
							fontWeight: 700,
							letterSpacing: "0.18em",
							textTransform: "uppercase",
							color: "#fbbf24",
							fontFamily: "system-ui, -apple-system, sans-serif",
						}}
					>
						Archival Record
					</span>
					<span
						style={{
							fontSize: 28,
							fontWeight: 600,
							lineHeight: 1.25,
							color: "#fafafa",
							fontFamily: "Georgia, 'Times New Roman', serif",
							textShadow: "0 1px 4px rgba(0,0,0,0.6)",
						}}
					>
						{text}
					</span>
				</div>
			</div>
		</div>
	);
};
