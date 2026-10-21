import { describe, expect, it } from "vitest";
import { horariosAbertosDaData } from "./CalendarioAgendamento";
import { HORARIOS_TERMOS } from "@/features/scheduling/api";

describe("assinatura dos termos — horários publicados pelo Admin", () => {
  it("oferece somente intervalos de meia hora entre 09:00 e 12:30", () => {
    expect(HORARIOS_TERMOS).toEqual([
      "09:00", "09:30", "10:00", "10:30",
      "11:00", "11:30", "12:00", "12:30",
    ]);
  });

  it("nunca cria slots fictícios quando a API não publicou nenhum", () => {
    expect(horariosAbertosDaData(null)).toEqual([]);
    expect(horariosAbertosDaData({ id: "d", data: "2099-10-22", vagasRestantes: 3 })).toEqual([]);
    expect(horariosAbertosDaData({ id: "d", data: "2099-10-22", vagasRestantes: 3, horarios: [] })).toEqual([]);
  });

  it("oculta o horário ocupado e mantém apenas os botões livres em ordem", () => {
    const slots = horariosAbertosDaData({
      id: "d", data: "2099-10-22", vagasRestantes: 2,
      horarios: [
        { id: "d", horario: "12:30", vagasRestantes: 1 },
        { id: "d", horario: "09:30", vagasRestantes: 0 },
        { id: "d", horario: "09:00", vagasRestantes: 1 },
      ],
    });
    expect(slots.map((s) => s.horario)).toEqual(["09:00", "12:30"]);
  });
});
