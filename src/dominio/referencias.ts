/** Las marcas, referencias y soportes se guardan como una lista separada por comas. */
export const partes = (s: string | null | undefined) => [...new Set((s ?? '').split(',').map((x) => x.trim()).filter(Boolean))];

/** Códigos citados que no existen en la auditoría. */
export const inexistentes = (s: string | null | undefined, codigos: string[]) => partes(s).filter((x) => !codigos.includes(x));
