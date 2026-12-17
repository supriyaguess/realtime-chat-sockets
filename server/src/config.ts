import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  // comma separated list of allowed browser origins
  CLIENT_URL: z.string().default("http://localhost:5173"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  MONGO_URL: z.string().default("mongodb://localhost:27017/flashhuddle"),
  // set to false to run the queue workers in a separate process
  RUN_WORKERS: z.enum(["true", "false"]).default("true").transform((v) => v === "true"),
  JWT_SECRET: z.string().min(16, "JWT_SECRET must be at least 16 characters"),
});

export type Config = z.infer<typeof schema>;

// Reads and validates the environment once, so a missing variable fails at
// start-up instead of in the middle of a request.
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment: ${problems}`);
  }
  return parsed.data;
};

export const allowedOrigins = (config: Config): string[] =>
  config.CLIENT_URL.split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean);
