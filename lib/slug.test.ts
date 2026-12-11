import { describe, expect, it } from "vitest";
import { sanitizeSlug } from "./slug";

describe("sanitizeSlug", () => {
  it("tira acento, põe minúsculo e troca espaço por hífen", () => {
    expect(sanitizeSlug("Educação Já!")).toBe("educacao-ja");
  });

  it("título longo corta na última palavra inteira, sem pedaço de palavra", () => {
    const slug = sanitizeSlug("Presidente Lula: 2 milhões de famílias da educação querem votar já");
    expect(slug).toBe("presidente-lula-2-milhoes-de-familias-da-educacao-querem");
    expect(slug.length).toBeLessThanOrEqual(60);
  });

  it("palavra que termina exatamente na letra 60 fica inteira", () => {
    const sixty = "a".repeat(55) + "-bbbb"; // 60 letras
    expect(sanitizeSlug(`${sixty} depois`)).toBe(sixty);
  });

  it("uma palavra só maior que 60 letras corta seco", () => {
    expect(sanitizeSlug("x".repeat(80))).toBe("x".repeat(60));
  });

  it("curto continua igual", () => {
    expect(sanitizeSlug("salve-o-parque")).toBe("salve-o-parque");
  });
});
