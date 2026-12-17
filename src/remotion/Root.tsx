import { Composition } from "remotion";
import {
	calculateDocumentaryDurationInFrames,
	DOCUMENTARY_COMPOSITION_ID,
	DOCUMENTARY_FPS,
	DOCUMENTARY_HEIGHT,
	DOCUMENTARY_WIDTH,
	DocumentaryPropsSchema,
	type DocumentaryProps,
} from "../lib/validation/render";
import {
	COMP_NAME,
	defaultMyCompProps,
	DURATION_IN_FRAMES,
	VIDEO_FPS,
	VIDEO_HEIGHT,
	VIDEO_WIDTH,
} from "../../types/constants";
import { DocumentaryComposition } from "./DocumentaryComposition";
import { Main } from "./MyComp/Main";
import { NextLogo } from "./MyComp/NextLogo";

const defaultDocumentaryProps: DocumentaryProps = {
	episodeId: "sample-preview",
	title: "Forgotten Mysteries — Documentary Preview",
	fps: 30,
	durationSeconds: 10,
	heygenBlobUrl: "https://example.com/sample-heygen.mp4",
	ambientAudioUrl: null,
	beats: [
		{
			beatIndex: 0,
			sectionName: "Opening Hook",
			narratorText:
				"In April 1953, a single declassified memorandum crossed a desk in Washington.",
			sfxCue: null,
			mood: "Clandestine & Tense",
			visualSource: "AVATAR",
			avatarLayout: "FULLSCREEN",
			lowerThirdText: "Declassified Memo · April 1953",
			kenBurnsMotion: "STATIC",
			selectedAssetUrl: null,
			cachedBlobUrl: null,
			mediaType: "image",
			startFrame: 0,
			endFrame: 300,
		},
	],
};

export const RemotionRoot: React.FC = () => {
	return (
		<>
			<Composition
				id={DOCUMENTARY_COMPOSITION_ID}
				component={DocumentaryComposition}
				schema={DocumentaryPropsSchema}
				durationInFrames={300}
				fps={DOCUMENTARY_FPS}
				width={DOCUMENTARY_WIDTH}
				height={DOCUMENTARY_HEIGHT}
				defaultProps={defaultDocumentaryProps}
				calculateMetadata={({ props }) => {
					const durationInFrames = calculateDocumentaryDurationInFrames(props);
					return {
						durationInFrames,
						fps: DOCUMENTARY_FPS,
						width: DOCUMENTARY_WIDTH,
						height: DOCUMENTARY_HEIGHT,
					};
				}}
			/>
			<Composition
				id={COMP_NAME}
				component={Main}
				durationInFrames={DURATION_IN_FRAMES}
				fps={VIDEO_FPS}
				width={VIDEO_WIDTH}
				height={VIDEO_HEIGHT}
				defaultProps={defaultMyCompProps}
			/>
			<Composition
				id="NextLogo"
				component={NextLogo}
				durationInFrames={300}
				fps={30}
				width={140}
				height={140}
				defaultProps={{
					outProgress: 0,
				}}
			/>
		</>
	);
};
