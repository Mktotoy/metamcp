import {
  createNamespaceFormSchema,
  CreateNamespaceRequestSchema,
  editNamespaceFormSchema,
} from "@repo/zod-types";
import { describe, expect, it } from "vitest";

const messageOf = (
  schema: typeof createNamespaceFormSchema,
  name: string,
): string | undefined => schema.safeParse({ name }).error?.issues[0]?.message;

describe("a namespace name", () => {
  it.each([createNamespaceFormSchema, editNamespaceFormSchema])(
    "names the allowed characters when it has others",
    (schema) => {
      for (const name of ["Union Indépendants", "a b", "é"]) {
        expect(messageOf(schema, name)).toBe(
          "validation:namespaceName.invalidCharacters",
        );
      }
      expect(messageOf(schema, "")).toBe("validation:namespaceName.required");
      expect(messageOf(schema, "Union-Independants_2")).toBeUndefined();
    },
  );

  it("is checked in the request as well as in the form", () => {
    expect(
      CreateNamespaceRequestSchema.safeParse({ name: "a b" }).success,
    ).toBe(false);
  });
});
