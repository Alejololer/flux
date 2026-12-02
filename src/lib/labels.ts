export const FLOW = [
  ["none", "Nada"],
  ["spotting", "Manchado"],
  ["light", "Ligero"],
  ["medium", "Medio"],
  ["heavy", "Abundante"],
] as const;

export const MUCUS = [
  ["dry", "Seco / nada"],
  ["sticky", "Pegajoso"],
  ["creamy", "Cremoso"],
  ["watery", "Acuoso"],
  ["eggwhite", "Clara de huevo"],
] as const;

export const LH = [
  ["neg", "Negativo"],
  ["pos", "Positivo"],
] as const;

export const TAGS: Record<string, [string, string][]> = {
  Síntomas: [
    ["colicos", "Cólicos"], ["dolor_cabeza", "Dolor de cabeza"], ["senos", "Senos sensibles"], ["hinchazon", "Hinchazón"],
    ["acne", "Acné"], ["cansancio", "Cansancio"], ["antojos", "Antojos"], ["nauseas", "Náuseas"], ["espalda", "Dolor de espalda"],
  ],
  Ánimo: [["feliz", "Feliz"], ["sensible", "Sensible"], ["triste", "Triste"], ["ansiosa", "Ansiosa"], ["irritable", "Irritable"]],
  Factores: [
    ["estres", "Estrés"], ["enfermedad", "Enfermedad"], ["viaje", "Viaje"], ["mal_sueno", "Dormí mal"],
    ["alcohol", "Alcohol"], ["ejercicio", "Ejercicio intenso"], ["medicamento", "Medicamento"],
  ],
  Intimidad: [["sexo_protegido", "Con protección"], ["sexo", "Sin protección"]],
};

export const TAG_LABEL: Record<string, string> = Object.fromEntries(Object.values(TAGS).flat());

export const fmt = (iso: string) =>
  new Date(iso + "T12:00:00Z").toLocaleDateString("es", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
