import { describe, expect, it } from "vitest";
import { suggestInstance } from "../suggest";

const instances = [{ id: "v", subdomain: "vulcabrs" }, { id: "a", subdomain: "lojaaurora" }, { id: "x", subdomain: "acme" }];

describe("suggestInstance", () => {
  it("tolera diferença pequena, acentos e nomes compostos", () => {
    expect(suggestInstance("Vulcabras", instances)).toBe("v");
    expect(suggestInstance("Vulcabras Azaleia S.A.", instances)).toBe("v");
    expect(suggestInstance("Loja Aurora", instances)).toBe("a");
    expect(suggestInstance("Acme Brasil", instances)).toBe("x");
  });
  it("não chuta quando não há semelhança", () => {
    expect(suggestInstance("Globex", instances)).toBeNull();
    expect(suggestInstance("AB", instances)).toBeNull();
    expect(suggestInstance("", instances)).toBeNull();
  });
});
