import { StudioWorkspace } from "@/components/studio/StudioWorkspace";

interface EpisodePageProps {
	params: Promise<{ id: string }>;
}

export default async function EpisodeStudioPage({ params }: EpisodePageProps) {
	const { id } = await params;
	return <StudioWorkspace episodeId={id} />;
}
