import type React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";

export interface FilmGrainOverlayProps {
	grainOpacity?: number;
}

/**
 * Lightweight procedural SVG film grain + subtle documentary radial vignette
 * unifying archival photos, newsreels, avatar footage, and Google Flow clips.
 */
export const FilmGrainOverlay: React.FC<FilmGrainOverlayProps> = ({
	grainOpacity = 0.075,
}) => {
	const frame = useCurrentFrame();
	// Step grain seed at 15fps feel (every 2 frames) for natural 35mm texture
	const seed = (Math.floor(frame / 2) % 24) + 1;

	return (
		<AbsoluteFill style={{ pointerEvents: "none", zIndex: 40 }}>
			{/* Subtle documentary edge vignette */}
			<AbsoluteFill
				style={{
					background:
						"radial-gradient(ellipse at center, rgba(0,0,0,0) 54%, rgba(0,0,0,0.52) 100%)",
				}}
			/>
			{/* Procedural SVG noise grain */}
			<svg
				width="100%"
				height="100%"
				style={{
					position: "absolute",
					inset: 0,
					opacity: grainOpacity,
					mixBlendMode: "overlay",
				}}
			>
				<filter id="fm-film-grain">
					<feTurbulence
						type="fractalNoise"
						baseFrequency="0.72"
						numOctaves={2}
						seed={seed}
						stitchTiles="stitch"
					/>
					<feColorMatrix type="saturate" values="0" />
				</filter>
				<rect width="100%" height="100%" filter="url(#fm-film-grain)" />
			</svg>
		</AbsoluteFill>
	);
};
