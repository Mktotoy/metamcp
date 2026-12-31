import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { platformLogo } from "@/lib/platform-logos";

import { ServiceLogo } from "./service-logo";

describe("ServiceLogo", () => {
  it("shows the logo, else the initial", () => {
    expect(
      renderToStaticMarkup(<ServiceLogo name="notion" src="data:," />),
    ).toContain('src="data:,"');
    expect(renderToStaticMarkup(<ServiceLogo name="_notion" />)).toContain(
      ">N<",
    );
  });

  it("finds a bundled logo by platform id", () => {
    expect(platformLogo("claude")).toBeTruthy();
    expect(platformLogo("nobody")).toBeUndefined();
  });
});
