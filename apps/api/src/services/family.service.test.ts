import { beforeEach, describe, expect, it, vi } from "vitest";
import { FamilyRole } from "../generated/prisma/client.js";
import { createFamily } from "./family.service.js";

const { mockFamilyCreate, mockFamilyMemberCreate, mockTransaction } =
  vi.hoisted(() => ({
    mockFamilyCreate: vi.fn(),
    mockFamilyMemberCreate: vi.fn(),
    mockTransaction: vi.fn(),
  }));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    $transaction: mockTransaction,
  },
}));

describe("createFamily", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockTransaction.mockImplementation(
      async (callback: (transaction: unknown) => unknown) =>
        callback({
          family: {
            create: mockFamilyCreate,
          },
          familyMember: {
            create: mockFamilyMemberCreate,
          },
        }),
    );
  });

  it("creates a family and assigns its creator as OWNER", async () => {
    const family = {
      id: 1,
      name: "The Capy Family",
      description: "Our happy family",
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const membership = {
      id: 1,
      role: FamilyRole.OWNER,
      joinedAt: new Date(),
    };

    mockFamilyCreate.mockResolvedValue(family);
    mockFamilyMemberCreate.mockResolvedValue(membership);

    const result = await createFamily(10, {
      name: "The Capy Family",
      description: "Our happy family",
    });

    expect(mockFamilyCreate).toHaveBeenCalledWith({
      data: {
        name: "The Capy Family",
        description: "Our happy family",
      },
    });

    expect(mockFamilyMemberCreate).toHaveBeenCalledWith({
      data: {
        familyId: 1,
        userId: 10,
        role: FamilyRole.OWNER,
      },
      select: {
        id: true,
        role: true,
        joinedAt: true,
      },
    });

    expect(result).toEqual({
      ...family,
      membership,
    });
  });

  it("creates a family without an optional description", async () => {
    mockFamilyCreate.mockResolvedValue({
      id: 2,
      name: "Happy Home",
      description: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    mockFamilyMemberCreate.mockResolvedValue({
      id: 2,
      role: FamilyRole.OWNER,
      joinedAt: new Date(),
    });

    await createFamily(20, {
      name: "Happy Home",
    });

    expect(mockFamilyCreate).toHaveBeenCalledWith({
      data: {
        name: "Happy Home",
      },
    });
  });

  it("uses a database transaction", async () => {
    mockFamilyCreate.mockResolvedValue({
      id: 3,
      name: "Test Family",
      description: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    mockFamilyMemberCreate.mockResolvedValue({
      id: 3,
      role: FamilyRole.OWNER,
      joinedAt: new Date(),
    });

    await createFamily(30, {
      name: "Test Family",
    });

    expect(mockTransaction).toHaveBeenCalledOnce();
  });
});
