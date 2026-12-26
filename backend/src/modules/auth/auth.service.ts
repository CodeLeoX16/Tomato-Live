import bcrypt from "bcryptjs";
import { Prisma, Role } from "@prisma/client";
import { prisma } from "../../config/prisma";
import { AppError } from "../../common/errors";
import { signToken } from "../../common/middleware/auth";
import type { LoginInput, RegisterInput } from "./auth.schema";

const PASSWORD_COST = 12;

type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: Role;
  restaurant: { id: string } | null;
  rider: { id: string } | null;
};

function createSession(user: SessionUser) {
  const entityId = user.rider?.id ?? user.restaurant?.id ?? user.id;
  return {
    user: { id: user.id, email: user.email, name: user.name, role: user.role },
    token: signToken({ sub: user.id, role: user.role, entityId }),
  };
}

export async function registerUser(input: RegisterInput) {
  const passwordHash = await bcrypt.hash(input.password, PASSWORD_COST);

  try {
    const user = await prisma.user.create({
      data: {
        email: input.email,
        name: input.name,
        role: input.role,
        passwordHash,
        ...(input.role === Role.RESTAURANT
          ? {
              restaurant: {
                create: {
                  name: input.restaurantName,
                  lat: input.lat,
                  lng: input.lng,
                },
              },
            }
          : {}),
        ...(input.role === Role.RIDER
          ? {
              rider: {
                create: {
                  capacity: input.capacity,
                  lat: input.lat,
                  lng: input.lng,
                },
              },
            }
          : {}),
      },
      include: { restaurant: { select: { id: true } }, rider: { select: { id: true } } },
    });

    return createSession(user);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists");
    }
    throw err;
  }
}

export async function loginUser(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email },
    include: { restaurant: { select: { id: true } }, rider: { select: { id: true } } },
  });

  if (!user?.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    throw new AppError(401, "INVALID_CREDENTIALS", "Email or password is incorrect");
  }

  return createSession(user);
}