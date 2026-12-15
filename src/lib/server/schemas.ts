import "server-only";
import { z } from "zod";

const short = (max: number) => z.string().trim().max(max);
const level = z.enum(["none", "basic", "conversational", "fluent", "native"]);

/** The profile fields the AI routes read. Extra fields are dropped. */
export const ProfileSchema = z.object({
  id: short(80),
  uid: short(80).optional(),
  nickname: short(40).min(1),
  avatar: short(16).optional().default(""),
  role: z.enum(["korean", "international"]),
  country: short(60),
  major: short(80).optional().default(""),
  koreanLevel: level,
  englishLevel: level,
  interests: z.array(short(30)).max(20).default([]),
  hobbies: z.array(short(30)).max(20).optional(),
  hobbyNote: short(60).optional(),
  goals: z.array(short(30)).max(10).default([]),
  intro: short(300).optional().default(""),
});

export const LangSchema = short(10).regex(/^[a-zA-Z-]+$/);

export const MatchBody = z.object({
  me: ProfileSchema,
  candidates: z.array(ProfileSchema).max(50),
  lang: LangSchema.optional().default("en"),
});

export const TranslateBody = z.object({
  text: z.string().max(4000),
  target: LangSchema,
});

export const BuddyBody = z.object({
  me: ProfileSchema,
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(2000) }))
    .max(200)
    .default([]),
  event: z.enum(["video-on", "friend"]).optional(),
  bot: short(30).optional(),
});

export const ReportBody = z.object({
  roomId: z.string().regex(/^[A-Za-z0-9-]{8,64}$/),
  reason: short(200).min(1),
});
