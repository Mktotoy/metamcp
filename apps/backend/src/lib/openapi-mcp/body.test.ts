import { describe, expect, it } from "vitest";

import { encodeBody } from "./encode-body";
import { compileTools } from "./operations";
import type { Json } from "./types";

const oas3 = (content: Json): Json => ({
  openapi: "3.0.0",
  paths: { "/x": { post: { requestBody: { required: true, content } } } },
});
const compile = (doc: Json) => compileTools(doc)[0];
const text = async (doc: Json, body: unknown) =>
  (await encodeBody(compile(doc), body))?.body;

describe("request bodies", () => {
  it("prefers JSON and accepts an object written as JSON text", async () => {
    const doc = oas3({
      "multipart/form-data": { schema: { type: "object" } },
      "application/json": { schema: { type: "object" } },
    });
    expect(await text(doc, { a: 1 })).toBe('{"a":1}');
    expect(await text(doc, '{"a":1}')).toBe('{"a":1}');
  });

  it("writes nested form fields with brackets", async () => {
    const doc = oas3({
      "application/x-www-form-urlencoded": {
        schema: { type: "object" },
        encoding: { items: { style: "deepObject", explode: true } },
      },
    });
    const sent = await text(doc, {
      items: [{ price: "p1" }],
      tags: ["a", "b"],
      metadata: { k: "v" },
    });
    expect(decodeURIComponent(String(sent))).toBe(
      "items[0][price]=p1&tags=a&tags=b&metadata[k]=v",
    );
  });

  it("sends files and fields as multipart", async () => {
    const doc = oas3({
      "multipart/form-data": {
        schema: {
          type: "object",
          properties: {
            file: { type: "string", format: "binary" },
            note: { type: "string" },
          },
        },
      },
    });
    const tool = compile(doc);
    expect(tool.fileFields).toEqual(["file"]);
    const encoded = await encodeBody(tool, {
      note: "hello",
      file: {
        filename: "a.txt",
        content_base64: Buffer.from("content").toString("base64"),
      },
    });
    const form = await new Response(encoded?.body, {
      headers: { "content-type": encoded?.contentType ?? "" },
    }).formData();
    expect(form.get("note")).toBe("hello");
    const file = form.get("file") as File;
    expect([file.name, await file.text()]).toEqual(["a.txt", "content"]);
    await expect(encodeBody(tool, { file: "/etc/passwd" })).rejects.toThrow(
      /needs a file/,
    );
  });

  it("compiles Swagger 2 form fields and required bodies", () => {
    const doc = (parameters: Json[]): Json => ({
      swagger: "2.0",
      paths: { "/x": { post: { parameters } } },
    });
    const form = compile(
      doc([
        { name: "channel", in: "formData", type: "string", required: true },
        { name: "text", in: "formData", type: "string" },
      ]),
    );
    expect(form.bodyType).toBe("application/x-www-form-urlencoded");
    expect(form.inputSchema).toMatchObject({
      required: ["body"],
      properties: { body: { required: ["channel"] } },
    });
    const upload = compile(doc([{ name: "f", in: "formData", type: "file" }]));
    expect(upload.bodyType).toBe("multipart/form-data");
    const json = compile(doc([{ name: "b", in: "body", required: true }]));
    expect(json.bodyRequired).toBe(true);
  });

  it("refuses a missing required body", async () => {
    const doc = oas3({ "application/json": { schema: { type: "object" } } });
    await expect(encodeBody(compile(doc), undefined)).rejects.toThrow(/body/);
  });
});
