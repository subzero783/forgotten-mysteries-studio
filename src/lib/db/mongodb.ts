import mongoose, { type Mongoose } from "mongoose";

interface MongooseCache {
	conn: Mongoose | null;
	promise: Promise<Mongoose> | null;
}

declare global {
	// eslint-disable-next-line no-var
	var __mongooseCache: MongooseCache | undefined;
}

const cached: MongooseCache = globalThis.__mongooseCache ?? {
	conn: null,
	promise: null,
};

if (!globalThis.__mongooseCache) {
	globalThis.__mongooseCache = cached;
}

/**
 * Returns a cached Mongoose connection safe for Vercel serverless cold starts
 * and Next.js hot module reloading.
 */
export async function connectToDatabase(): Promise<Mongoose> {
	if (cached.conn) {
		return cached.conn;
	}

	const uri = process.env.MONGODB_URI;
	if (!uri) {
		throw new Error(
			"MONGODB_URI is not set. Add it to .env.local (see .env.example).",
		);
	}

	if (!cached.promise) {
		cached.promise = mongoose
			.connect(uri, {
				bufferCommands: false,
				maxPoolSize: 10,
			})
			.then((mongooseInstance) => mongooseInstance)
			.catch((error: unknown) => {
				cached.promise = null;
				throw error;
			});
	}

	cached.conn = await cached.promise;
	return cached.conn;
}
