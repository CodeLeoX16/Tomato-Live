import { Role } from "@prisma/client";
import { z } from "zod";

const credentials = {
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().transform((value) => value.toLowerCase()),
  password: z
    .string()
    .min(8)
    .max(72)
    .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Password must be at most 72 bytes"),
};

export const registerSchema = z.discriminatedUnion("role", [
  z.object({ ...credentials, role: z.literal(Role.CUSTOMER) }),
  z.object({
    ...credentials,
    role: z.literal(Role.RESTAURANT),
    restaurantName: z.string().trim().min(1).max(120),
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }),
  z.object({
    ...credentials,
    role: z.literal(Role.RIDER),
    capacity: z.number().int().min(1).max(10).default(2),
    lat: z.number().min(-90).max(90).default(0),
    lng: z.number().min(-180).max(180).default(0),
  }),
]);

export const loginSchema = z.object({
  email: credentials.email,
  password: z.string().min(1).max(72),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
