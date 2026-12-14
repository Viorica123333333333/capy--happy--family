import { prisma } from "../lib/prisma.js";
import { FamilyRole } from "../generated/prisma/client.js";

export async function createFamily(
  userId: number,
  input: {
    name: string;
    description?: string;
  },
) {
  return prisma.$transaction(async (transaction) => {
    const family = await transaction.family.create({
      data: {
        name: input.name,
        ...(input.description !== undefined
          ? { description: input.description }
          : {}),
      },
    });

    const membership = await transaction.familyMember.create({
      data: {
        familyId: family.id,
        userId,
        role: FamilyRole.OWNER,
      },
      select: {
        id: true,
        role: true,
        joinedAt: true,
      },
    });

    return {
      ...family,
      membership,
    };
  });
}
