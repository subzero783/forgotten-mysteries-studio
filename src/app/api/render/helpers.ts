import { execFileSync } from "node:child_process";
import path from "node:path";

export function bundleRemotionProject(bundleDir: string): void {
	const binName = process.platform === "win32" ? "remotion.cmd" : "remotion";
	const remotionBin = path.join(process.cwd(), "node_modules", ".bin", binName);

	try {
		execFileSync(remotionBin, ["bundle", "--out-dir", `./${bundleDir}`], {
			cwd: process.cwd(),
			stdio: "inherit",
			shell: process.platform === "win32",
		});
	} catch (e) {
		const stderr = (e as { stderr?: Buffer }).stderr?.toString() ?? "";
		throw new Error(`Remotion bundle failed: ${stderr}`);
	}
}

export type RenderProgress =
	| { type: "phase"; phase: string; progress: number; subtitle?: string }
	| { type: "done"; url: string; size: number }
	| { type: "error"; message: string };

export type OnProgressFn = (message: RenderProgress) => Promise<void>;

export function formatSSE(message: RenderProgress): string {
	return `data: ${JSON.stringify(message)}\n\n`;
}
