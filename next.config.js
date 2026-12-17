const { BUILD_DIR } = require("./build-dir.mjs");

/** @type {import('next').NextConfig} */
const nextConfig = {
	reactStrictMode: true,
	images: {
		remotePatterns: [
			{ protocol: "https", hostname: "**.public.blob.vercel-storage.com" },
			{ protocol: "https", hostname: "upload.wikimedia.org" },
			{ protocol: "https", hostname: "archive.org" },
			{ protocol: "https", hostname: "**.archive.org" },
			{ protocol: "https", hostname: "tile.loc.gov" },
			{ protocol: "https", hostname: "www.loc.gov" },
			{ protocol: "https", hostname: "**.loc.gov" },
			{ protocol: "https", hostname: "cdn.pixabay.com" },
			{ protocol: "https", hostname: "pixabay.com" },
		],
	},
	// Include the Remotion bundle in the API route
	outputFileTracingIncludes: {
		"/api/render": [
			"./" + BUILD_DIR + "/**/*",
			"./render.ts",
			"./ensure-browser.ts",
		],
	},
};

module.exports = nextConfig;
